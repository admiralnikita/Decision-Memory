try:
    from .celery import app as celery_app
except Exception:  # Celery optional for local/tests without dependency
    celery_app = None

__all__ = ("celery_app",)
