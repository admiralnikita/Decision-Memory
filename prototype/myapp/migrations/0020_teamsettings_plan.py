from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("myapp", "0019_alter_asyncjob_id_alter_auditlog_id_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="teamsettings",
            name="plan",
            field=models.CharField(
                choices=[("free", "free"), ("pro", "pro"), ("premium", "premium")],
                default="free",
                max_length=16,
            ),
        ),
    ]

