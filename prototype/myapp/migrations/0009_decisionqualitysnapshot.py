from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("myapp", "0008_dnausage_status"),
    ]

    operations = [
        migrations.CreateModel(
            name="DecisionQualitySnapshot",
            fields=[
                ("id", models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("period_start", models.DateField()),
                ("period_end", models.DateField()),
                ("level", models.CharField(max_length=32)),
                ("summary", models.TextField(blank=True)),
                ("signals", models.JSONField(default=dict)),
                ("computed_at", models.DateTimeField(auto_now_add=True)),
                ("team", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="dqs_snapshots", to="myapp.team")),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(fields=("team", "period_start", "period_end"), name="unique_dqs_snapshot_period")
                ],
            },
        ),
        migrations.AddIndex(
            model_name="decisionqualitysnapshot",
            index=models.Index(fields=["team", "period_start"], name="dqs_team_period_idx"),
        ),
    ]
