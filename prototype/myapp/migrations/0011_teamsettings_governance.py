from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('myapp', '0010_teamsettings'),
    ]

    operations = [
        migrations.AddField(
            model_name='teamsettings',
            name='governance_enabled',
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name='teamsettings',
            name='min_evaluated_decisions',
            field=models.PositiveSmallIntegerField(choices=[(3, '3'), (5, '5'), (10, '10')], default=5),
        ),
        migrations.AddField(
            model_name='teamsettings',
            name='risk_escalation_weeks',
            field=models.PositiveSmallIntegerField(choices=[(2, '2'), (4, '4')], default=4),
        ),
        migrations.AddField(
            model_name='teamsettings',
            name='executive_only_insights',
            field=models.BooleanField(default=False),
        ),
    ]
