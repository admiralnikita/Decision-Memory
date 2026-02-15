from django.db import migrations, models


def backfill_status(apps, schema_editor):
    DNAUsage = apps.get_model("myapp", "DNAUsage")
    DNAUsage.objects.filter(efficiency_score__isnull=False).update(status="EVALUATED")
    DNAUsage.objects.filter(efficiency_score__isnull=True).update(status="APPLIED")


class Migration(migrations.Migration):

    dependencies = [
        ("myapp", "0007_dnausage_accountability"),
    ]

    operations = [
        migrations.AddField(
            model_name="dnausage",
            name="status",
            field=models.CharField(
                choices=[("DRAFT", "Draft"), ("APPLIED", "Applied"), ("EVALUATED", "Evaluated")],
                db_index=True,
                default="DRAFT",
                max_length=20,
            ),
        ),
        migrations.RunPython(backfill_status, migrations.RunPython.noop),
    ]
