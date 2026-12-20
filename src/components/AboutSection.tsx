import { Clock3, Heart, MapPin, ShieldCheck } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { SectionHeading } from './SectionHeading';

const VALUES = [
  {
    icon: Heart,
    title: 'Dignity first',
    text: 'Every programme protects the self-respect of the people it serves — no conditions on kindness.',
  },
  {
    icon: MapPin,
    title: 'Local ownership',
    text: 'Programmes are designed with neighbourhood committees and run by residents, not delivered from a distance.',
  },
  {
    icon: ShieldCheck,
    title: 'Open reporting',
    text: 'Costs, reach and outcomes are published for every initiative, down to the cost of a single meal.',
  },
  {
    icon: Clock3,
    title: 'Long-term commitment',
    text: 'Multi-year programmes with measurable milestones, rather than seasonal drives.',
  },
];

export function AboutSection({
  heading,
  description,
  logoUrl,
}: {
  heading: string;
  description: string;
  logoUrl?: string;
}) {
  return (
    <section id="about" className="relative overflow-hidden bg-bone py-20 sm:py-24">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 h-[320px] w-[620px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_center,hsl(var(--gold)/0.20),transparent_70%)]"
      />
      <div className="relative mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col items-center text-center">
          <SectionHeading
            eyebrow="What is Helping Hands?"
            title={heading}
            description={description}
            align="center"
            className="max-w-2xl"
          />
          <div className="mt-8 flex flex-col items-center">
            {logoUrl ? (
              <BrandMark
                src={logoUrl}
                loading="lazy"
                sizes="160px"
                className="h-24 w-32 sm:h-28 sm:w-40"
                alt="Helping Hands Foundation"
              />
            ) : (
              <>
                <BrandMark className="h-20 w-20 sm:h-24 sm:w-24" />
                <p className="mt-4 font-heading text-[15px] font-extrabold uppercase tracking-[0.18em] text-maroon sm:text-[17px]">
                  Helping Hands
                </p>
                <p className="mt-1.5 font-heading text-[10px] font-semibold uppercase tracking-[0.42em] text-gold sm:text-[11px]">
                  Foundation
                </p>
              </>
            )}
          </div>
        </div>

        <div className="mx-auto mt-10 max-w-3xl space-y-4 text-center text-[15.5px] leading-[1.8] text-ink/65 sm:text-[16px]">
          <p>
            Helping Hands Foundation began in 2016 with one evening kitchen in Islamabad and eleven
            volunteers. Today we run education support, women's skills academies, food relief and
            welfare programmes across Islamabad and Peshawar — with the same rule that started it:
            nothing is decided for a community without that community in the room.
          </p>
          <p>
            We serve families every week of the year. Your donation is what keeps that service
            running — and every rupee is reported back to you.
          </p>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {VALUES.map((item) => (
            <div
              key={item.title}
              className="group rounded-2xl border border-ink/8 bg-white p-5 shadow-[0_18px_40px_-36px_rgba(43,29,27,0.7)] transition duration-300 hover:-translate-y-1 hover:border-maroon/25 hover:shadow-[0_26px_52px_-34px_hsl(var(--maroon)/0.45)]"
            >
              <span className="grid h-10 w-10 place-items-center rounded-xl border border-gold/30 bg-gold-soft text-gold transition group-hover:bg-gold group-hover:text-white">
                <item.icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
              </span>
              <h3 className="mt-4 font-heading text-[14.5px] font-bold text-ink">{item.title}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink/60">{item.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
