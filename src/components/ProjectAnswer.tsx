// Answer block under «في سطور»: the same text and classes as the pre-rendered page
// (netlify/functions/_project-answer.cjs builds both), so the page reads the same before and after JS.
export interface ProjectAnswerData { question: string; lines: string[]; unitHref: string; phase: null | { name: string; href: string } }

export default function ProjectAnswer({ answer }: { answer: ProjectAnswerData | null }) {
  if (!answer) return null;
  return (
    <section className="mt-4 max-w-4xl rounded-2xl border border-[#d9b87c]/40 bg-white/5 p-5" aria-label={answer.question}>
      <h2 className="text-base font-bold text-[#ecd9ae]">{answer.question}</h2>
      {answer.lines.map((line) => <p key={line} className="mt-2 leading-7 text-white/85">{line}</p>)}
      {(answer.unitHref || answer.phase) && (
        <p className="mt-3 flex flex-wrap gap-4 text-sm">
          {answer.unitHref && <a className="font-bold text-[#f0bd4f] underline underline-offset-4 hover:text-white" href={answer.unitHref}>شوف الوحدة دي وتفاصيلها ←</a>}
          {answer.phase && <a className="font-bold text-[#f0bd4f] underline underline-offset-4 hover:text-white" href={answer.phase.href}>{`أسعار مرحلة ${answer.phase.name} الجديدة ←`}</a>}
        </p>
      )}
    </section>
  );
}
