from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
from django.utils import timezone


class Migration(migrations.Migration):

    dependencies = [
        ("myapp", "0006_event_team"),
    ]

    operations = [
        migrations.AddField(
            model_name="dnausage",
            name="initiated_by",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="initiated_dna_usages",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name="dnausage",
            name="initiated_at",
            field=models.DateTimeField(default=timezone.now),
            preserve_default=False,
        ),
    ]
