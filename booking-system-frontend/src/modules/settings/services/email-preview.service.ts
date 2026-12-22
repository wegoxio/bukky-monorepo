import { apiFetch } from '@/modules/http/services/api';

export type EmailPreviewTemplate = 'BOOKING' | 'ACCOUNT_ACCESS';

export type EmailPreviewEvent =
  | 'BOOKING_CREATED'
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_RESCHEDULED'
  | 'BOOKING_COMPLETED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_REMINDER_DAY_BEFORE';

export type EmailPreviewAudience = 'CUSTOMER' | 'TENANT_ADMIN' | 'EMPLOYEE';

export type EmailPreviewThemeOverride = {
  primary?: string;
  secondary?: string;
  tertiary?: string;
  textPrimary?: string;
  textSecondary?: string;
};

export type EmailPreviewRequest = {
  template?: EmailPreviewTemplate;
  event?: EmailPreviewEvent;
  audience?: EmailPreviewAudience;
  theme?: EmailPreviewThemeOverride;
  appName?: string;
  logoUrl?: string;
};

export type EmailPreviewResult = {
  template: EmailPreviewTemplate;
  event: EmailPreviewEvent | null;
  audience: EmailPreviewAudience | null;
  subject: string;
  html: string;
  text: string;
};

function toSearchParams(payload: EmailPreviewRequest): string {
  const params = new URLSearchParams();

  if (payload.template) params.set('template', payload.template);
  if (payload.event) params.set('event', payload.event);
  if (payload.audience) params.set('audience', payload.audience);
  if (payload.appName) params.set('appName', payload.appName);
  if (payload.logoUrl) params.set('logoUrl', payload.logoUrl);

  Object.entries(payload.theme ?? {}).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });

  return params.toString();
}

export async function fetchEmailPreview(
  payload: EmailPreviewRequest,
  token: string,
): Promise<EmailPreviewResult> {
  const search = toSearchParams(payload);

  return apiFetch<EmailPreviewResult>(`/notifications/email-preview${search ? `?${search}` : ''}`, {
    method: 'GET',
    token,
  });
}
