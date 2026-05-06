from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("myapp", "0023_performance_indexes"),
    ]

    operations = [
        migrations.AddField(
            model_name="dnausage",
            name="actual_outcome_summary",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.AddField(
            model_name="dnausage",
            name="expected_outcome_confidence",
            field=models.CharField(
                blank=True,
                choices=[("LOW", "Low"), ("MEDIUM", "Medium"), ("HIGH", "High")],
                default="MEDIUM",
                max_length=10,
            ),
        ),
        migrations.AddField(
            model_name="dnausage",
            name="expected_outcome_metric",
            field=models.CharField(blank=True, default="", max_length=255),
        ),
        migrations.AddField(
            model_name="dnausage",
            name="expected_outcome_target",
            field=models.CharField(blank=True, default="", max_length=255),
        ),
        migrations.AddField(
            model_name="dnausage",
            name="lessons_learned",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.AddField(
            model_name="dnausage",
            name="outcome_review_date",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="dnausage",
            name="outcome_status",
            field=models.CharField(
                blank=True,
                choices=[
                    ("PENDING", "Pending"),
                    ("SUCCESS", "Success"),
                    ("PARTIAL", "Partial"),
                    ("FAILED", "Failed"),
                ],
                default="PENDING",
                max_length=20,
            ),
        ),
        migrations.AddIndex(
            model_name="dnausage",
            index=models.Index(fields=["target_event", "outcome_review_date"], name="usage_target_outcome_idx"),
        ),
        migrations.AddIndex(
            model_name="dnausage",
            index=models.Index(fields=["dna_record", "outcome_status"], name="usage_record_outcome_idx"),
        ),
    ]
