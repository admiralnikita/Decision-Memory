from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('myapp', '0001_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='dnarecord',
            name='confidence',
            field=models.CharField(
                choices=[('LOW', 'Low'), ('MEDIUM', 'Medium'), ('HIGH', 'High')],
                default='MEDIUM',
                max_length=10,
                blank=True,
            ),
        ),
        migrations.AddField(
            model_name='dnarecord',
            name='evidence_snippet',
            field=models.CharField(
                blank=True,
                default='',
                help_text='Короткая цитата из исходного текста',
                max_length=200,
            ),
        ),
    ]
