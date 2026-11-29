import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useZabaan } from '@/context/zabaan-context';
export function MicGuidance() {
 const { micBlocked, embedded, error, setFallback, newDeal } = useZabaan();
 if (!error) return null;
 return <aside role="alert" className="mx-5 mt-4 rounded-md border border-warning/30 bg-warning-soft p-3 text-xs text-warning">
  <p className="leading-5">{error}</p>
  {micBlocked && <><p className="mt-1 leading-5 text-muted-foreground">{embedded ? 'This embedded preview may block microphone access.' : 'Your browser may need microphone permission or speech recognition support.'}</p><Button variant="outline" className="mt-2 h-auto w-full whitespace-normal py-2 text-xs" onClick={() => window.open(window.location.href, '_blank', 'noopener,noreferrer')}><ExternalLink />Open in Full Chrome Tab</Button><Button variant="link" className="h-auto w-full whitespace-normal text-[10px]" onClick={() => setFallback(true)}>Test Live Parser with Custom Text</Button><Button variant="link" className="h-auto w-full whitespace-normal text-[10px]" onClick={newDeal}>Use Preset Demos</Button></>}
 </aside>;
}
