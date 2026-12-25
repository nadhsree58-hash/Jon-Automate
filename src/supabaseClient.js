import { createClient } from '@supabase/supabase-js';

let client = null;

export function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (!client) {
    client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
  }
  return client;
}

export function isSupabaseEnabled() {
  return !!getSupabase();
}

export async function syncApplicationToSupabase(app) {
  const sb = getSupabase();
  if (!sb) return null;
  const { data, error } = await sb
    .from('applications')
    .insert([{
      job_key: app.jobKey,
      title: app.title,
      company: app.company,
      portal: app.portal,
      location: app.location || '',
      match_score: app.matchScore || 0,
      status: app.status || 'Applied',
      resume_filename: app.resumeFile || null,
      injected_keywords: app.injectedKeywords || [],
      tracking_id: app.trackingId || null
    }])
    .select()
    .single();
  if (error) {
    console.warn('[supabase] Failed to insert application:', error.message);
    return null;
  }
  return data;
}

export async function uploadResumeToSupabaseStorage(filename, bufferOrText) {
  const sb = getSupabase();
  if (!sb) return null;
  const bucket = process.env.SUPABASE_RESUME_BUCKET || 'resumes';
  const storagePath = `uploads/${Date.now()}-${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const { error } = await sb.storage.from(bucket).upload(storagePath, bufferOrText, {
    upsert: true,
    contentType: filename.endsWith('.pdf') ? 'application/pdf' : 'text/plain'
  });
  if (error) {
    console.warn('[supabase] Resume storage upload skipped:', error.message);
    return null;
  }
  return storagePath;
}
