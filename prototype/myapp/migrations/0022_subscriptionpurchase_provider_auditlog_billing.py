from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("myapp", "0021_subscriptionpurchase"),
    ]

    operations = [
        migrations.AddField(
            model_name="subscriptionpurchase",
            name="provider",
            field=models.CharField(
                choices=[("internal", "internal"), ("apipay", "apipay")],
                default="internal",
                max_length=32,
            ),
        ),
        migrations.AlterField(
            model_name="auditlog",
            name="action",
            field=models.CharField(
                choices=[
                    ("CAPTURE", "Capture"),
                    ("REPLICATE", "Replicate"),
                    ("EVALUATE", "Evaluate"),
                    ("SHARE_LINK", "Share Link"),
                    ("BILLING", "Billing"),
                ],
                max_length=32,
            ),
        ),
    ]
