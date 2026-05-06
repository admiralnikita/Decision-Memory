from django.conf import settings
from django.db import models
from django.db.models.signals import post_save
from django.dispatch import receiver


class Team(models.Model):
    name = models.CharField(max_length=200)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class TeamSettings(models.Model):
    PLAN_CHOICES = [
        ("free", "free"),
        ("pro", "pro"),
        ("premium", "premium"),
    ]
    REPORT_DAYS_CHOICES = [
        (30, "30"),
        (60, "60"),
        (90, "90"),
    ]
    EVALUATION_SCALE_CHOICES = [
        (5, "5"),
        (10, "10"),
    ]
    SHARE_TTL_CHOICES = [
        (24, "24"),
        (168, "168"),
        (720, "720"),
    ]
    RETENTION_CHOICES = [
        (6, "6"),
        (12, "12"),
        (24, "24"),
    ]
    SNAPSHOT_FREQUENCY_CHOICES = [
        ("weekly", "weekly"),
        ("biweekly", "biweekly"),
    ]
    GOVERNANCE_THRESHOLD_CHOICES = [
        (3, "3"),
        (5, "5"),
        (10, "10"),
    ]
    RISK_ESCALATION_CHOICES = [
        (2, "2"),
        (4, "4"),
    ]
    SLA_DAYS_CHOICES = [
        (7, "7"),
        (14, "14"),
        (30, "30"),
    ]

    team = models.OneToOneField(
        Team,
        on_delete=models.CASCADE,
        related_name="settings",
    )
    plan = models.CharField(
        max_length=16,
        choices=PLAN_CHOICES,
        default="free",
    )
    default_report_days = models.PositiveSmallIntegerField(
        default=60,
        choices=REPORT_DAYS_CHOICES,
    )
    evaluation_scale_max = models.PositiveSmallIntegerField(
        default=10,
        choices=EVALUATION_SCALE_CHOICES,
    )
    min_evaluation_coverage = models.DecimalField(
        max_digits=3,
        decimal_places=2,
        default=0.70,
    )
    allow_share_links = models.BooleanField(default=True)
    share_link_ttl_hours = models.PositiveSmallIntegerField(
        default=168,
        choices=SHARE_TTL_CHOICES,
    )
    data_retention_months = models.PositiveSmallIntegerField(
        default=12,
        choices=RETENTION_CHOICES,
    )
    snapshot_frequency = models.CharField(
        max_length=16,
        default="weekly",
        choices=SNAPSHOT_FREQUENCY_CHOICES,
    )
    governance_enabled = models.BooleanField(default=False)
    min_evaluated_decisions = models.PositiveSmallIntegerField(
        default=5,
        choices=GOVERNANCE_THRESHOLD_CHOICES,
    )
    risk_escalation_weeks = models.PositiveSmallIntegerField(
        default=4,
        choices=RISK_ESCALATION_CHOICES,
    )
    default_sla_days = models.PositiveSmallIntegerField(
        default=14,
        choices=SLA_DAYS_CHOICES,
    )
    executive_only_insights = models.BooleanField(default=False)
    weekly_summary_enabled = models.BooleanField(default=False)
    quality_decline_alert_enabled = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Settings for {self.team_id}"


class TeamMembership(models.Model):
    ROLE_CHOICES = [
        ("OWNER", "Owner"),
        ("MEMBER", "Member"),
    ]

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="memberships")
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default="MEMBER")
    last_seen = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"{self.user_id} -> {self.team_id} ({self.role})"

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "team"], name="unique_team_membership"),
        ]
        indexes = [
            models.Index(fields=["team", "role"], name="membership_team_role_idx"),
            models.Index(fields=["user", "team"], name="membership_user_team_idx"),
        ]


@receiver(post_save, sender=Team)
def _ensure_team_settings(sender, instance, created, **kwargs):
    if created:
        TeamSettings.objects.get_or_create(team=instance)


class TeamInvitation(models.Model):
    STATUS_CHOICES = [
        ("PENDING", "Pending"),
        ("ACCEPTED", "Accepted"),
        ("DECLINED", "Declined"),
    ]

    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="invitations")
    email = models.EmailField()
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="team_invitations_sent",
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="PENDING")
    created_at = models.DateTimeField(auto_now_add=True)
    responded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["team", "email", "status"],
                name="unique_team_invite_status",
            )
        ]

    def __str__(self):
        return f"Invite {self.email} -> {self.team_id} ({self.status})"


class Notification(models.Model):
    KIND_CHOICES = [
        ("INVITE", "Invite"),
        ("INFO", "Info"),
    ]
    STATUS_CHOICES = [
        ("ACTIVE", "Active"),
        ("RESOLVED", "Resolved"),
    ]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    kind = models.CharField(max_length=30, choices=KIND_CHOICES, default="INFO")
    title = models.CharField(max_length=200)
    message = models.TextField(blank=True, default="")
    data = models.JSONField(default=dict, blank=True)
    is_read = models.BooleanField(default=False)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="ACTIVE")
    invite = models.ForeignKey(
        TeamInvitation,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notifications",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"{self.user_id} -> {self.kind} ({self.title})"


class SubscriptionPurchase(models.Model):
    PROVIDER_CHOICES = [
        ("internal", "internal"),
        ("apipay", "apipay"),
    ]
    PLAN_CHOICES = [
        ("pro", "pro"),
        ("premium", "premium"),
    ]
    STATUS_CHOICES = [
        ("CREATED", "Created"),
        ("CONFIRMED", "Confirmed"),
        ("FAILED", "Failed"),
        ("CANCELLED", "Cancelled"),
    ]

    team = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name="subscription_purchases",
    )
    initiated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="subscription_purchases",
    )
    target_plan = models.CharField(max_length=16, choices=PLAN_CHOICES)
    amount_usd = models.PositiveIntegerField()
    currency = models.CharField(max_length=8, default="USD")
    provider = models.CharField(max_length=32, choices=PROVIDER_CHOICES, default="internal")
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="CREATED")
    checkout_token = models.CharField(max_length=64, unique=True, db_index=True)
    external_payment_id = models.CharField(max_length=128, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [
            models.Index(fields=["team", "status"], name="purchase_team_status_idx"),
            models.Index(fields=["team", "-created_at"], name="purchase_team_created_idx"),
        ]

    def __str__(self):
        return f"{self.team_id} -> {self.target_plan} ({self.status})"

class Event(models.Model):
    """
    Контекст продуктового решения (например, запуск фичи, эксперимент, релиз).
    Служит фильтром для AI: мы ищем прошлые решения только из похожих по масштабу и формату контекстов.
    is_completed=False -> стадия планирования (Decision Planning Context).
    is_completed=True -> исторический контекст решения.
    """
    FORMAT_CHOICES = [
        ('OFFLINE', 'Офлайн'),
        ('ONLINE', 'Онлайн'),
        ('HYBRID', 'Гибрид'),
    ]

    team = models.ForeignKey(
        "Team",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="events",
    )
    title = models.CharField(max_length=200)
    description = models.TextField(help_text="Цели, аудитория и основная идея контекста решения")
    event_format = models.CharField(max_length=20, choices=FORMAT_CHOICES, default='OFFLINE')
    attendees_count = models.PositiveIntegerField(help_text="Примерный масштаб контекста решения")
    date = models.DateField()
    
                                                                               
    is_completed = models.BooleanField(default=False)

    class Meta:
        indexes = [
            models.Index(fields=["team", "date"], name="event_team_date_idx"),
            models.Index(fields=["team", "event_format"], name="event_team_format_idx"),
            models.Index(fields=["team", "attendees_count"], name="event_team_scale_idx"),
            models.Index(fields=["team", "is_completed"], name="event_team_completed_idx"),
        ]

    def __str__(self):
        status = "✅" if self.is_completed else "📅"
        return f"{status} {self.title} ({self.attendees_count} чел.)"


class DNARecord(models.Model):
    """
    Атомарное прошлое решение. Извлекается AI из завершенных контекстов.
    """
    CATEGORY_CHOICES = [
        ('LOGISTICS', 'Логистика и площадка'),
        ('MARKETING', 'Маркетинг и PR'),
        ('CONTENT', 'Контент и спикеры'),
        ('TECH', 'Техническое оснащение'),
        ('BUDGET', 'Финансы и спонсоры'),
        ('RISKS', 'Управление рисками'),
    ]
    CONFIDENCE_CHOICES = [
        ('LOW', 'Low'),
        ('MEDIUM', 'Medium'),
        ('HIGH', 'High'),
    ]

    source_event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='dna_source')
    category = models.CharField(max_length=50, choices=CATEGORY_CHOICES)
    
    title = models.CharField(max_length=255, help_text="Суть решения в одном предложении")
    core_instruction = models.TextField(help_text="Конкретный алгоритм действий для принятого решения")
    
                                                     
    impact_metric = models.CharField(max_length=255, help_text="Пример: 'Сократило время отклика на 30%'")
    confidence = models.CharField(
        max_length=10,
        choices=CONFIDENCE_CHOICES,
        default='MEDIUM',
        blank=True,
    )
    evidence_snippet = models.CharField(
        max_length=200,
        blank=True,
        default="",
        help_text="Короткая цитата из исходного текста",
    )

    class Meta:
        indexes = [
            models.Index(fields=["source_event", "category"], name="dna_source_category_idx"),
            models.Index(fields=["source_event", "title"], name="dna_source_title_idx"),
        ]

    def __str__(self):
        return f"[{self.category}] {self.title}"


class DNAUsage(models.Model):
    """
    Применение решения. Показывает, как прошлое решение адаптируется в новом контексте.
    """
    STATUS_CHOICES = [
        ("DRAFT", "Draft"),
        ("APPLIED", "Applied"),
        ("EVALUATED", "Evaluated"),
    ]
    OUTCOME_STATUS_CHOICES = [
        ("PENDING", "Pending"),
        ("SUCCESS", "Success"),
        ("PARTIAL", "Partial"),
        ("FAILED", "Failed"),
    ]
    target_event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='dna_usages')
    dna_record = models.ForeignKey(DNARecord, on_delete=models.CASCADE, related_name='usages')
    initiated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="initiated_dna_usages",
    )
    initiated_at = models.DateTimeField(auto_now_add=True)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="owned_dna_usages",
    )
    due_at = models.DateField(null=True, blank=True)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="DRAFT",
        db_index=True,
    )
    
                                                                       
    adaptation_notes = models.TextField(blank=True, help_text="Как адаптировать это решение под текущие условия")
    expected_outcome_metric = models.CharField(max_length=255, blank=True, default="")
    expected_outcome_target = models.CharField(max_length=255, blank=True, default="")
    expected_outcome_confidence = models.CharField(
        max_length=10,
        choices=DNARecord.CONFIDENCE_CHOICES,
        default="MEDIUM",
        blank=True,
    )
    outcome_review_date = models.DateField(null=True, blank=True)
    outcome_status = models.CharField(
        max_length=20,
        choices=OUTCOME_STATUS_CHOICES,
        default="PENDING",
        blank=True,
    )
    actual_outcome_summary = models.TextField(blank=True, default="")
    lessons_learned = models.TextField(blank=True, default="")
    
                                                                            
    efficiency_score = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        unique_together = ('target_event', 'dna_record')
        indexes = [
            models.Index(fields=["target_event", "status"], name="usage_target_status_idx"),
            models.Index(fields=["target_event", "due_at"], name="usage_target_due_idx"),
            models.Index(fields=["dna_record", "initiated_at"], name="usage_record_initiated_idx"),
            models.Index(fields=["target_event", "outcome_review_date"], name="usage_target_outcome_idx"),
            models.Index(fields=["dna_record", "outcome_status"], name="usage_record_outcome_idx"),
        ]

    def __str__(self):
        return f"Applying Decision #{self.dna_record.id} to Context #{self.target_event.id}"


class DecisionQualitySnapshot(models.Model):
    team = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name="dqs_snapshots",
    )
    period_start = models.DateField()
    period_end = models.DateField()
    level = models.CharField(max_length=32)
    summary = models.TextField(blank=True)
    signals = models.JSONField(default=dict)
    computed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["team", "period_start", "period_end"],
                name="unique_dqs_snapshot_period",
            )
        ]
        indexes = [
            models.Index(fields=["team", "period_start"], name="dqs_team_period_idx"),
        ]
                          


class AuditLog(models.Model):
    ACTION_CHOICES = [
        ("CAPTURE", "Capture"),
        ("REPLICATE", "Replicate"),
        ("EVALUATE", "Evaluate"),
        ("SHARE_LINK", "Share Link"),
        ("BILLING", "Billing"),
    ]

    team = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name="audit_logs",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    action = models.CharField(max_length=32, choices=ACTION_CHOICES)
    object_type = models.CharField(max_length=64)
    object_id = models.PositiveIntegerField(null=True, blank=True)
    payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.action} {self.object_type}#{self.object_id}"

class AsyncJob(models.Model):
    STATUS_CHOICES = [
        ("PENDING", "Pending"),
        ("RUNNING", "Running"),
        ("SUCCEEDED", "Succeeded"),
        ("FAILED", "Failed"),
    ]
    TYPE_CHOICES = [
        ("CAPTURE", "Capture"),
        ("REPLICATE", "Replicate"),
    ]

    team = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name="async_jobs",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="async_jobs",
    )
    job_type = models.CharField(max_length=32, choices=TYPE_CHOICES)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="PENDING")
    input_payload = models.JSONField(default=dict)
    output_payload = models.JSONField(default=dict, blank=True)
    error_message = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.job_type} {self.status} ({self.id})"
