-- Restores the sheet payload from before the evening fact-find columns.

create or replace function pipeline.web_lead_sheet_payload(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'lead_id', p.id,
    'reference', p.reference,
    'submitted_at', p.submitted_at,
    'full_name', p.full_name,
    'email', p.email,
    'phone', p.phone,
    'postcode', coalesce(p.security_postcode, p.answers->>'security_postcode'),
    'address', coalesce(p.security_address, p.answers->>'security_address'),
    'loan_amount', p.loan_amount,
    'purpose', p.purpose,
    'utm_source', p.utm_source,
    'utm_medium', p.utm_medium,
    'utm_campaign', p.utm_campaign,
    'utm_content', p.utm_content,
    'contact_consent', p.contact_consent,
    'consent_text_version', p.consent_text_version,
    'owner_name', s.display_name,
    'status', p.status,
    'contacted_at', p.contacted_at,
    'next_action', p.next_action,
    'notes', coalesce(p.staff_note, p.answers->>'notes'),
    'is_test', p.is_test,
    'ai_call_consent', p.ai_call_consent,
    'no_chase', coalesce(p.answers->>'no_chase', 'false') = 'true'
  )
  from pipeline.web_leads p
  left join pipeline.staff_seats s on s.seat_code = p.assigned_seat
  where p.id = p_id;
$$;
