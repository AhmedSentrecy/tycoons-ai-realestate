import { useEffect, useState } from "react";
import { brainLinked } from "@/lib/brainLinked";
import { watchEvidence } from "@/lib/evidenceRefresh";
import { paymentRequest } from "@/lib/unitPaymentQuote";
import { isEnglish, tr } from "@/lib/homeLanguage";
import { motion } from "framer-motion";
import SeeMore from "@/components/home/SeeMore";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { globalFaqs } from "@/data/content";

const ease = [0.22, 1, 0.36, 1] as const;

type Answer = { q: string; a: string };
function useCompanyAnswers() {
  const [answers, setAnswers] = useState<Answer[]>([]);
  useEffect(() => {
    if (!brainLinked || isEnglish()) return;
    let pending: AbortController | undefined;
    function refresh() {
      pending?.abort();
      setAnswers([]);
      const controller = pending = new AbortController();
      void paymentRequest("get_property_details", { company_faq: true }, controller.signal).then(data => {
        if (controller.signal.aborted || !Array.isArray(data?.answers)) return;
        setAnswers(data.answers.flatMap(r =>
          typeof r?.question === "string" && typeof r.answer === "string" && r.evidence?.confirmedAt
            ? [{ q: r.question, a: r.answer }] : []));
      });
    }
    const off = watchEvidence(refresh);
    refresh();
    return () => { pending?.abort(); off(); };
  }, []);
  return brainLinked ? answers : globalFaqs;
}

export default function FaqSection() {
  const answers = useCompanyAnswers();
  if (brainLinked && !answers.length) return null;
  return (
    <section id="faq" className="scroll-mt-20 bg-[#f4f6fa] py-16 lg:py-20">
      <div className="mx-auto max-w-4xl px-5 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 26 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.8, ease }}
          className="mb-8 text-center"
        >
          <div className="mb-4 flex items-center justify-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-[#d99a2b]" />
            <span className="text-sm font-medium text-[#b47c17]">{tr("عندك سؤال؟")}</span>
          </div>
          <h2 className="text-3xl font-extrabold text-[#0f1724] sm:text-4xl">
            {tr("الأسئلة الشائعة")}</h2>
          <p className="mx-auto mt-3 max-w-md text-sm font-light leading-relaxed text-[#6b7585]">
            {brainLinked?"إجابات راجعها فريق تايكونز.":tr("كل اللي محتاج تعرفه عن الشراء من المطور مباشرة والبحث بالذكاء الاصطناعي.")}</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.85, delay: 0.1, ease }}
        >
          <Accordion type="single" collapsible className="space-y-3">
            {answers.slice(0, 5).map((f, i) => (
              <AccordionItem
                key={i}
                value={`faq-${i}`}
                className="rounded-xl border border-[#dde4ee] bg-white/70 px-5 transition-colors data-[state=open]:border-[#d99a2b]/50 data-[state=open]:bg-white"
              >
                <AccordionTrigger className="py-4 text-right text-base font-bold text-[#0f1724] hover:no-underline [&>svg]:text-[#d99a2b]">
                  {brainLinked ? f.q : tr(f.q)}
                </AccordionTrigger>
                <AccordionContent className="pb-4 text-sm font-light leading-relaxed text-[#556070]">
                  {brainLinked ? f.a : tr(f.a)}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8, delay: 0.3 }}
          className="mt-7 text-center"
        >
          <SeeMore href="/faq" label={tr("المزيد من الأسئلة")} />
        </motion.div>
      </div>
    </section>
  );
}
