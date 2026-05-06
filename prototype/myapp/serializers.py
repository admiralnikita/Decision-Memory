from rest_framework import serializers
from django.utils import timezone
from django.contrib.auth import get_user_model
from .models import (
    Event,
    DNARecord,
    DNAUsage,
    Team,
    TeamSettings,
    TeamInvitation,
    Notification,
    TeamMembership,
)
from .services.subscription_plans import get_plan_capabilities

class DNACaptureRequestSerializer(serializers.Serializer):
    raw_text = serializers.CharField(allow_blank=False, max_length=20000)

    def validate(self, attrs):
        source_event = self.context.get("source_event")
        if source_event and not source_event.is_completed:
            raise serializers.ValidationError(
                "Decision context must be completed (is_completed=True) to capture past decisions."
            )
        return attrs


class DNAReplicateRequestSerializer(serializers.Serializer):
    dna_record_ids = serializers.ListField(
        child=serializers.IntegerField(),
        allow_empty=False,
    )


class EventSerializer(serializers.ModelSerializer):
    class Meta:
        model = Event
        fields = '__all__'
        read_only_fields = ['team']


class TeamSerializer(serializers.ModelSerializer):
    class Meta:
        model = Team
        fields = ['id', 'name', 'created_at']


class TeamSettingsSerializer(serializers.ModelSerializer):
    plan_caps = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = TeamSettings
        fields = [
            "plan",
            "default_report_days",
            "evaluation_scale_max",
            "min_evaluation_coverage",
            "allow_share_links",
            "share_link_ttl_hours",
            "data_retention_months",
            "snapshot_frequency",
            "governance_enabled",
            "min_evaluated_decisions",
            "risk_escalation_weeks",
            "default_sla_days",
            "executive_only_insights",
            "weekly_summary_enabled",
            "quality_decline_alert_enabled",
            "plan_caps",
            "updated_at",
            "created_at",
        ]
        read_only_fields = ["plan_caps", "updated_at", "created_at"]

    def validate_min_evaluation_coverage(self, value):
        if value < 0.50 or value > 0.90:
            raise serializers.ValidationError("min_evaluation_coverage must be between 0.50 and 0.90.")
        return value

    def validate_share_link_ttl_hours(self, value):
        if value not in (24, 168, 720):
            raise serializers.ValidationError("share_link_ttl_hours must be one of 24, 168, 720.")
        return value

    def get_plan_caps(self, obj):
        return get_plan_capabilities(obj.plan)


class TeamInvitationSerializer(serializers.ModelSerializer):
    class Meta:
        model = TeamInvitation
        fields = ["id", "team", "email", "status", "created_at", "responded_at"]
        read_only_fields = ["status", "created_at", "responded_at", "team"]


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = [
            "id",
            "kind",
            "title",
            "message",
            "data",
            "is_read",
            "status",
            "created_at",
            "resolved_at",
            "invite",
        ]
        read_only_fields = ["id", "created_at"]


class TeamMemberSerializer(serializers.ModelSerializer):
    email = serializers.ReadOnlyField(source="user.email")
    status = serializers.SerializerMethodField()
    user_id = serializers.ReadOnlyField(source="user.id")

    class Meta:
        model = TeamMembership
        fields = ["user_id", "email", "status", "last_seen"]

    def get_status(self, obj):
        if not obj.last_seen:
            return "offline"
        threshold = timezone.now() - timezone.timedelta(minutes=5)
        return "online" if obj.last_seen >= threshold else "offline"


class DNARecordSerializer(serializers.ModelSerializer):
                                                                                   
    source_context = serializers.SerializerMethodField()
    avg_score = serializers.FloatField(read_only=True)
    rated_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = DNARecord
        fields = [
            'id', 'source_event', 'category', 
            'title', 'core_instruction', 'impact_metric',
            'confidence', 'evidence_snippet',
            'source_context', 'avg_score', 'rated_count',
        ]
        read_only_fields = ['source_event']                                           

    def get_source_context(self, obj):
        return f"{obj.source_event.title} ({obj.source_event.attendees_count} контекст, {obj.source_event.event_format})"


class DNAUsageSerializer(serializers.ModelSerializer):
                                                                                            
    dna_record_title = serializers.ReadOnlyField(source='dna_record.title')
    dna_record_category = serializers.ReadOnlyField(source='dna_record.category')
    original_impact = serializers.ReadOnlyField(source='dna_record.impact_metric')
    initiated_by_name = serializers.SerializerMethodField(read_only=True)
    initiated_at = serializers.DateTimeField(read_only=True)
    owner = serializers.PrimaryKeyRelatedField(
        queryset=get_user_model().objects.all(),
        required=False,
        allow_null=True,
    )
    owner_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = DNAUsage
        fields = [
            'id', 'target_event', 'dna_record',
            'adaptation_notes', 'efficiency_score',
            'expected_outcome_metric', 'expected_outcome_target',
            'expected_outcome_confidence', 'outcome_review_date',
            'outcome_status', 'actual_outcome_summary', 'lessons_learned',
            'dna_record_title', 'dna_record_category', 'original_impact',
            'initiated_by_name', 'initiated_at',
            'owner', 'owner_name', 'due_at',
            'status',
        ]
        read_only_fields = ['adaptation_notes', 'target_event'] 
                                                                
    def validate_efficiency_score(self, value):
        if value is None:
            return value
        max_scale = 10
        if getattr(self, "instance", None):
            target_event = getattr(self.instance, "target_event", None)
            team_settings = getattr(getattr(target_event, "team", None), "settings", None)
            if team_settings and getattr(team_settings, "evaluation_scale_max", None):
                max_scale = team_settings.evaluation_scale_max
        if value < 1 or value > max_scale:
            raise serializers.ValidationError(
                f"efficiency_score must be between 1 and {max_scale}."
            )
        return value

    def validate(self, attrs):
        instance = getattr(self, "instance", None)
        status_value = attrs.get("status") or getattr(instance, "status", None)
        outcome_status = attrs.get("outcome_status") or getattr(instance, "outcome_status", "PENDING")
        actual_outcome_summary = attrs.get("actual_outcome_summary")
        lessons_learned = attrs.get("lessons_learned")

        if status_value == "DRAFT":
            if outcome_status and outcome_status != "PENDING":
                raise serializers.ValidationError(
                    {"outcome_status": "Cannot review outcome for a draft decision. Apply it first."}
                )
            if actual_outcome_summary:
                raise serializers.ValidationError(
                    {"actual_outcome_summary": "Cannot store actual outcome for a draft decision."}
                )
            if lessons_learned:
                raise serializers.ValidationError(
                    {"lessons_learned": "Cannot store lessons learned for a draft decision."}
                )
        return attrs

    def get_initiated_by_name(self, obj):
        user = getattr(obj, "initiated_by", None)
        if not user:
            return None
        return user.get_full_name() or user.get_username() or getattr(user, "email", None)

    def get_owner_name(self, obj):
        user = getattr(obj, "owner", None)
        if not user:
            return None
        return user.get_full_name() or user.get_username() or getattr(user, "email", None)
