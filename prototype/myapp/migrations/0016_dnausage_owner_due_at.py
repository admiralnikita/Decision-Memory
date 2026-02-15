from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("myapp", "0015_notification_resolved_at_notification_status"),
    ]

    operations = [
        migrations.AddField(
            model_name="dnausage",
            name="owner",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="owned_dna_usages",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name="dnausage",
            name="due_at",
            field=models.DateField(blank=True, null=True),
        ),
    ]
