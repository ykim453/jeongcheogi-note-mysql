// Browser publishable key only. Both functions run with the anonymous role.
const visitSite = location.origin === studyStaticSiteOrigin ? "study" :
  location.origin === studyLegacyOrigin ? "legacy" : null;
if (startVisitMetrics(visitSite, () => ({
  enabled:true, url:"https://mwkkfscqeedodbihzhnh.supabase.co",
  publishableKey:"sb_publishable_M6YyEcmBZf9f7UHAYqhkFQ_T2IRYJco"
}))) return;
