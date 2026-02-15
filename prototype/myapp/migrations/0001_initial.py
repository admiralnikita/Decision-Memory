                                               

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
    ]

    operations = [
        migrations.CreateModel(
            name='Event',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('title', models.CharField(max_length=200)),
                ('description', models.TextField(help_text='Цели, аудитория и основная идея')),
                ('event_format', models.CharField(choices=[('OFFLINE', 'Офлайн'), ('ONLINE', 'Онлайн'), ('HYBRID', 'Гибрид')], default='OFFLINE', max_length=20)),
                ('attendees_count', models.PositiveIntegerField(help_text='Примерное количество участников')),
                ('date', models.DateField()),
                ('is_completed', models.BooleanField(default=False)),
            ],
        ),
        migrations.CreateModel(
            name='DNARecord',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('category', models.CharField(choices=[('LOGISTICS', 'Логистика и площадка'), ('MARKETING', 'Маркетинг и PR'), ('CONTENT', 'Контент и спикеры'), ('TECH', 'Техническое оснащение'), ('BUDGET', 'Финансы и спонсоры'), ('RISKS', 'Управление рисками')], max_length=50)),
                ('title', models.CharField(help_text='Суть решения в одном предложении', max_length=255)),
                ('core_instruction', models.TextField(help_text='Конкретный алгоритм действий')),
                ('impact_metric', models.CharField(help_text="Пример: 'Сократило время регистрации на 30%'", max_length=255)),
                ('source_event', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='dna_source', to='myapp.event')),
            ],
        ),
        migrations.CreateModel(
            name='DNAUsage',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('adaptation_notes', models.TextField(blank=True, help_text='Как адаптировать этот опыт под текущие условия')),
                ('efficiency_score', models.PositiveSmallIntegerField(blank=True, null=True)),
                ('dna_record', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='usages', to='myapp.dnarecord')),
                ('target_event', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='dna_usages', to='myapp.event')),
            ],
            options={
                'unique_together': {('target_event', 'dna_record')},
            },
        ),
    ]
