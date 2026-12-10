export function KoursLoading({ label = "Chargement…", logo = "/api/demo/brand/logo" }: { label?: string; logo?: string }) {
  return <div className="tn-kours-loading" role="status">
    <img src={logo} alt="Kours" width="110" height="36" />
    <span>{label}</span>
  </div>;
}
