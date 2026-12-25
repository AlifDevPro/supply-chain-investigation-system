-- AI_PROVIDER=openai: extraction rows may now record the remote provider. Additive: existing rows already satisfy
-- the wider check. OpenAI is only called for organizations whose organization_ai_settings.enabled is true.

alter table ai_extractions drop constraint ai_extractions_provider_check;
alter table ai_extractions add constraint ai_extractions_provider_check check (provider in ('mock', 'ollama', 'openai'));
