from django.db import migrations, models
import django.db.models.deletion


def create_team_settings(apps, schema_editor):
    Team = apps.get_model('myapp', 'Team')
    TeamSettings = apps.get_model('myapp', 'TeamSettings')
    for team in Team.objects.all():
        TeamSettings.objects.get_or_create(team=team)


class Migration(migrations.Migration):

    dependencies = [
        ('myapp', '0009_decisionqualitysnapshot'),
    ]

    operations = [
        migrations.CreateModel(
            name='TeamSettings',
            fields=[
                ('id', models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('default_report_days', models.PositiveSmallIntegerField(choices=[(30, '30'), (60, '60'), (90, '90')], default=60)),
                ('evaluation_scale_max', models.PositiveSmallIntegerField(choices=[(5, '5'), (10, '10')], default=10)),
                ('min_evaluation_coverage', models.DecimalField(decimal_places=2, default=0.7, max_digits=3)),
                ('allow_share_links', models.BooleanField(default=True)),
                ('share_link_ttl_hours', models.PositiveSmallIntegerField(choices=[(24, '24'), (168, '168'), (720, '720')], default=168)),
                ('data_retention_months', models.PositiveSmallIntegerField(choices=[(6, '6'), (12, '12'), (24, '24')], default=12)),
                ('snapshot_frequency', models.CharField(choices=[('weekly', 'weekly'), ('biweekly', 'biweekly')], default='weekly', max_length=16)),
                ('weekly_summary_enabled', models.BooleanField(default=False)),
                ('quality_decline_alert_enabled', models.BooleanField(default=False)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('team', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='settings', to='myapp.team')),
            ],
        ),
        migrations.RunPython(create_team_settings, migrations.RunPython.noop),
    ]
