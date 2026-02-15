from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("myapp", "0016_dnausage_owner_due_at"),
    ]

    operations = [
        migrations.AddField(
            model_name="teamsettings",
            name="default_sla_days",
            field=models.PositiveSmallIntegerField(
                choices=[(7, "7"), (14, "14"), (30, "30")],
                default=14,
            ),
        ),
    ]
