from django.contrib import admin, messages

from .models import Event, DNARecord, DNAUsage, Team, TeamMembership, TeamInvitation, Notification, SubscriptionPurchase
from .services.billing import confirm_checkout


@admin.register(SubscriptionPurchase)
class SubscriptionPurchaseAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "team",
        "target_plan",
        "status",
        "amount_usd",
        "currency",
        "initiated_by",
        "created_at",
        "confirmed_at",
    )
    list_filter = ("status", "target_plan", "currency", "created_at")
    search_fields = ("team__name", "checkout_token", "external_payment_id", "initiated_by__email")
    readonly_fields = ("checkout_token", "created_at", "updated_at", "confirmed_at")
    actions = ("approve_selected",)

    @admin.action(description="Approve selected purchases")
    def approve_selected(self, request, queryset):
        approved = 0
        skipped = 0
        for purchase in queryset.select_related("team"):
            if purchase.status != "CREATED":
                skipped += 1
                continue
            confirm_checkout(
                team=purchase.team,
                checkout_token=purchase.checkout_token,
                external_payment_id=purchase.external_payment_id or "",
            )
            approved += 1

        if approved:
            self.message_user(
                request,
                f"Approved {approved} purchase(s). Team plans updated.",
                level=messages.SUCCESS,
            )
        if skipped:
            self.message_user(
                request,
                f"Skipped {skipped} purchase(s) because status is not CREATED.",
                level=messages.WARNING,
            )


admin.site.register(Event)
admin.site.register(DNARecord)
admin.site.register(DNAUsage)
admin.site.register(TeamMembership)
admin.site.register(Team)
admin.site.register(TeamInvitation)
admin.site.register(Notification)
