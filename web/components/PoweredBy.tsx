/** The small "powered by eRomman" line shown under the 24Dokan logo on every page. */
export function PoweredBy({ dark = false, center = false }: { dark?: boolean; center?: boolean }) {
  return (
    <span className={`block text-[10px] leading-none ${center ? 'text-center' : ''} ${dark ? 'text-white/60' : 'text-slate-500'}`}>
      powered by eRomman
    </span>
  );
}
