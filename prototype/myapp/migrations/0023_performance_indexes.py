from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("myapp", "0022_subscriptionpurchase_provider_auditlog_billing"),
    ]

    operations = [
        migrations.AddConstraint(
            model_name="teammembership",
            constraint=models.UniqueConstraint(fields=("user", "team"), name="unique_team_membership"),
        ),
        migrations.AddIndex(
            model_name="teammembership",
            index=models.Index(fields=["team", "role"], name="membership_team_role_idx"),
        ),
        migrations.AddIndex(
            model_name="teammembership",
            index=models.Index(fields=["user", "team"], name="membership_user_team_idx"),
        ),
        migrations.AddIndex(
            model_name="event",
            index=models.Index(fields=["team", "date"], name="event_team_date_idx"),
        ),
        migrations.AddIndex(
            model_name="event",
            index=models.Index(fields=["team", "event_format"], name="event_team_format_idx"),
        ),
        migrations.AddIndex(
            model_name="event",
            index=models.Index(fields=["team", "attendees_count"], name="event_team_scale_idx"),
        ),
        migrations.AddIndex(
            model_name="event",
            index=models.Index(fields=["team", "is_completed"], name="event_team_completed_idx"),
        ),
        migrations.AddIndex(
            model_name="dnarecord",
            index=models.Index(fields=["source_event", "category"], name="dna_source_category_idx"),
        ),
        migrations.AddIndex(
            model_name="dnarecord",
            index=models.Index(fields=["source_event", "title"], name="dna_source_title_idx"),
        ),
        migrations.AddIndex(
            model_name="dnausage",
            index=models.Index(fields=["target_event", "status"], name="usage_target_status_idx"),
        ),
        migrations.AddIndex(
            model_name="dnausage",
            index=models.Index(fields=["target_event", "due_at"], name="usage_target_due_idx"),
        ),
        migrations.AddIndex(
            model_name="dnausage",
            index=models.Index(fields=["dna_record", "initiated_at"], name="usage_record_initiated_idx"),
        ),
    ]
