/** The room's one kind of button. */
export function Btn({ children, onClick, strong, tight, title }: { children: React.ReactNode; onClick(): void; strong?: boolean; tight?: boolean; title?: string }) {
  return (
    <button type="button" title={title} onClick={onClick} className="inline-flex items-center rounded-full text-sm font-medium whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d9b26a] active:scale-[.98]"
      style={{ minHeight: 40, padding: strong ? "0 20px" : tight ? "0 11px" : "0 15px", color: strong ? "#1c130a" : "#f4ead6", background: strong ? "#ead2a0" : "rgba(18,12,8,.5)", border: strong ? "0" : "1px solid rgba(244,234,214,.2)", backdropFilter: strong ? undefined : "blur(10px)", WebkitBackdropFilter: strong ? undefined : "blur(10px)", transition: "transform .12s, background .2s" }}>
      {children}
    </button>
  );
}
