-- Adds the evening fact-find fields to the sheet payload. Existing A–T columns stay first.

create or replace function pipeline.web_lead_sheet_payload(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'lead_id', p.reference,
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
    'no_chase', coalesce(p.answers->>'no_chase', 'false') = 'true',
    'applicant_dob', p.answers->>'applicant_dob',
    'joint_applicant_dob', coalesce(p.answers->>'applicant_2_dob', p.answers->>'joint_applicant_dob'),
    'tenure', p.answers->>'property_tenure',
    'lease_years', p.answers->>'lease_years_remaining',
    'first_charge_status', coalesce(p.answers->>'first_charge_status', p.answers->>'property_first_charge_status'),
    'charges_redemptions', concat_ws('. ',
      nullif(p.answers->>'redemption_structure', ''),
      case when coalesce(p.answers->>'second_charges', '') <> '' then 'Second charge: ' || (p.answers->>'second_charges') else null end
    ),
    'legal_allowance', coalesce(p.answers->>'legal_allowance', p.answers->>'legal_buffer'),
    'contingency', coalesce(p.answers->>'contingency', p.answers->>'contingency_buffer'),
    'front_runner', p.answers->>'front_runner',
    'solicitor_choice', coalesce(p.answers->>'solicitor_option', p.answers->>'panel_solicitor_opt_in'),
    'lor_status', lor.status,
    'lor_version', lor.version_no
  )
  from pipeline.web_leads p
  left join pipeline.staff_seats s on s.seat_code = p.assigned_seat
  left join lateral (
    select v.status, v.version_no
    from pipeline.lor_versions v
    where v.case_key = 'web:' || p.id::text
    order by v.version_no desc
    limit 1
  ) lor on true
  where p.id = p_id;
$$;

revoke all on function pipeline.web_lead_sheet_payload(uuid) from public, anon, authenticated;
grant execute on function pipeline.web_lead_sheet_payload(uuid) to service_role;
