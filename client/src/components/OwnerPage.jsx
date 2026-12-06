import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronRight } from "lucide-react";
import { resolveImageUrl } from "../utils/imageUrl";
import { getIndianYear } from "../utils/dateTime";

const API_BASE = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";

const DEFAULT_OWNER_DATA = {
  name: "Pooja Verma",
  role: "Founder",
  tagline: "Timeless Indian Heritage • Handcrafted Luxury Ethnic Wear",
  introduction: "Founded by Pooja Verma, Nari Pehnawa is a woman-led Indian ethnic wear label rooted in the handloom heritage of Uttar Pradesh — bringing breathable, heirloom-grade craftsmanship into everyday wardrobes.",
  quote: "My dream has always been to bring the royal elegance of authentic Indian handlooms into everyday life — handcrafted for women, by women, with uncompromised fabric purity, honest pricing, and genuine trust.",
  description: "Working directly with generational master weavers and rural women tailors across Uttar Pradesh, Pooja Verma personally oversees fabric purity, thread count density, color-fastness, and true Indian fit margins so every garment reflects honest pricing and lasting craft.",
  image: "/pooja-verma.jpg",
  origin: "Deoria & Sultanpur, Uttar Pradesh (Traditional Purvanchal Handloom & Artisan Heartland)",
  education: "Bachelor of Arts (B.A.) • Rishi Raj Mahavidyalaya, Katka, Sultanpur (Dr. Ram Manohar Lohia Avadh University, RMLAU)",
  craft_expertise: "Direct Artisan Loom Sourcing, 100% Breathable Pure Cotton & Thread Count Density Testing",
  core_mission: "Women Self-Reliance, Fair Artisan Livelihoods & Heirloom Handcrafted Luxury at Honest Pricing",
  story_title: "The Journey of Nari Pehnawa",
  story_subtitle: "From Generational Weaving Looms to Wardrobes Across India",
  story_paragraphs: [
    "Nari Pehnawa was born out of a profound dream: to bring genuine, royal Indian ethnic wear into everyday wardrobes with uncompromising authenticity, pure fabric comfort, and honest pricing. Founded by Pooja Verma, the brand represents woman-led entrepreneurship rooted firmly in the rich cultural soil of Purvanchal, Uttar Pradesh.",
    "Having grown up in Deoria and completed her Bachelor of Arts from Rishi Raj Mahavidyalaya, Katka, Sultanpur (affiliated to Dr. Ram Manohar Lohia Avadh University - RMLAU), Pooja observed a critical dilemma in the ethnic wear space. Commercial fast-fashion was flooding wardrobes with synthetic polyester blends and rigid fits, while high-end designer boutiques charged exorbitant prices that ordinary families could not afford.",
    "Refusing to accept compromises on comfort and authenticity, Pooja journeyed directly to traditional handloom artisan clusters across Uttar Pradesh. Working closely alongside generational master weavers and tailors, she personally inspected yarn densities, thread counts, vegetable dye stability, and reinforced lock-stitch seams to ensure lasting durability and effortless drape.",
    "What started as a passionate mission has grown into a beloved ethnic label trusted by women nationwide. Today, Nari Pehnawa connects skilled rural artisans directly to modern households, ensuring fair livelihoods for craft families and heirloom-grade ethnic wear for every customer.",
    "Every single kurti, suit set, and handcrafted ensemble carries Pooja's personal seal of quality, honest pricing, and genuine devotion to Indian handloom pride."
  ],
  trust_title: "The Pillars of Uncompromising Trust",
  trust_subtitle: "Every thread, every silhouette, and every promise backed by our personal founder commitment.",
  trust_items: [
    {
      title: "100% Pure Breathable Fabric Guarantee",
      desc: "Hand-tested for breathability, pure cotton density, and color-fastness with zero skin-irritating synthetics. Fabrics crafted to breathe with you all day long."
    },
    {
      title: "Direct-From-Loom Fair Honest Pricing",
      desc: "We completely eliminate middleman broker markups. Every single rupee goes directly into artisan craft density and premium fabric quality."
    },
    {
      title: "Generous 2-3 Inch Tailored Alteration Margins",
      desc: "Every ensemble features generous 2-3 inch inner margins and tailored armholes designed specifically for real Indian women's body silhouettes."
    },
    {
      title: "Transparent Doorstep Experience",
      desc: "Real product photographs with no deceptive lighting or filters, honest fabric weight disclosures, and dedicated founder-backed customer support."
    },
    {
      title: "Fair Artisan Wages & Women Empowerment",
      desc: "Providing sustainable year-round employment to rural women tailors and multigenerational handloom artisan families across Uttar Pradesh."
    }
  ],
  vision_title: "Our Guiding Promise",
  vision_quote: "To deliver heirloom-grade, breathable, and regal Indian ethnic wear into every household — straight from artisan looms with complete transparency and fair pricing.",
  brand_values: [
    {
      title: "Direct Loom Sourcing",
      desc: "Hand-selecting fabrics directly from artisan clusters across Uttar Pradesh to ensure pure cotton breathability, vivid natural dyes, and heirloom texture."
    },
    {
      title: "True Indian Fit Margins",
      desc: "Generous 2-3 inch inner margins and tailored armholes designed specifically for real Indian body contours, ensuring freedom of movement and graceful drape."
    },
    {
      title: "Accessible Luxury",
      desc: "Eliminating multi-tier distributor markups so that authentic royal craftsmanship remains within honest, transparent reach."
    },
    {
      title: "Artisan Empowerment",
      desc: "Partnering directly with local women tailors and multigenerational artisan families, celebrating sustainable Indian handcraft."
    }
  ]
};

const PROCESS_STEPS = [
  {
    step: "01",
    phase: "Cluster Sourcing",
    title: "Direct Loom Sourcing",
    desc: "Traveling directly to weaving hubs across Uttar Pradesh, hand-selecting high-grade cotton and silk fibers from generational artisans."
  },
  {
    step: "02",
    phase: "Quality Testing",
    title: "Pure Fabric & Density Verification",
    desc: "Rigorous yarn count, color fastness, and breathability checks to guarantee skin-friendly, long-lasting comfort with zero synthetic itch."
  },
  {
    step: "03",
    phase: "Master Tailoring",
    title: "True Indian Fit Construction",
    desc: "Crafted with generous 2-3 inch inner alteration margins and tailored armholes, ensuring effortless drape for real women's bodies."
  },
  {
    step: "04",
    phase: "Ethical Delivery",
    title: "Transparent Doorstep Luxury",
    desc: "Packaged securely with honest fabric disclosures and shipped directly to your wardrobe with fair compensation returned to weavers."
  }
];

const OwnerPage = () => {
  const [owner, setOwner] = useState(DEFAULT_OWNER_DATA);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    window.scrollTo(0, 0);

    const fetchOwner = async () => {
      try {
        const res = await fetch(`${API_BASE}/owner/?_t=${Date.now()}`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.name) {
            // Only selected dynamic owner fields are hydrated from DB;
            // all remaining business story, values, trust & process sections stay static.
            setOwner((prev) => ({
              ...prev,
              name: data.name ?? prev.name,
              role: data.role || prev.role || "Founder",
              tagline:
                data.tagline && !data.tagline.includes("Tadka")
                  ? data.tagline
                  : prev.tagline,
              introduction: data.introduction ?? prev.introduction,
              quote: data.quote ?? prev.quote,
              description: data.description ?? prev.description,
              image: data.image ?? prev.image,
              origin: data.origin ?? prev.origin,
              education: data.education ?? prev.education,
              craft_expertise: data.craft_expertise ?? prev.craft_expertise,
              core_mission: data.core_mission ?? prev.core_mission,
            }));
          }
        }
      } catch (err) {
        console.warn("Could not fetch owner profile from API, using default data:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchOwner();
    window.addEventListener("np_cache_invalidated", fetchOwner);

    const pageTitle = `Meet The Founder | Pooja Verma — Nari Pehnawa`;
    document.title = pageTitle;

    const metaTags = {
      description:
        "Meet Pooja Verma, the Founder behind Nari Pehnawa. Discover her journey of women self-reliance, authentic handloom heritage, pure breathable fabrics, and transparent ethnic fashion.",
      keywords:
        "Nari Pehnawa, Nari Pehnawa Founder, Pooja Verma, Women Entrepreneurship, Indian Ethnic Wear, Handloom Heritage, Authentic Kurtis, Handcrafted Fashion India, Purvanchal Handlooms",
      "og:title": pageTitle,
      "og:description":
        "Discover the inspiring journey of Pooja Verma, Founder of Nari Pehnawa — authentic handloom fashion directly from artisan looms.",
      "og:image": "https://www.naripehnawa.com/pooja-verma.jpg",
      "og:url": "https://www.naripehnawa.com/owner",
      "og:type": "profile",
      "og:site_name": "Nari Pehnawa",
      "twitter:card": "summary_large_image",
      "twitter:title": pageTitle,
      "twitter:description":
        "Discover the inspiring journey of Pooja Verma, Founder of Nari Pehnawa — authentic handloom fashion directly from artisan looms.",
      "twitter:image": "https://www.naripehnawa.com/pooja-verma.jpg",
    };

    const elementsToCleanup = [];
    Object.entries(metaTags).forEach(([key, val]) => {
      let el;
      if (key.startsWith("og:")) {
        el = document.querySelector(`meta[property="${key}"]`);
        if (!el) {
          el = document.createElement("meta");
          el.setAttribute("property", key);
          document.head.appendChild(el);
          elementsToCleanup.push(el);
        }
      } else if (key.startsWith("twitter:")) {
        el = document.querySelector(`meta[name="${key}"]`);
        if (!el) {
          el = document.createElement("meta");
          el.setAttribute("name", key);
          document.head.appendChild(el);
          elementsToCleanup.push(el);
        }
      } else {
        el = document.querySelector(`meta[name="${key}"]`);
        if (!el) {
          el = document.createElement("meta");
          el.setAttribute("name", key);
          document.head.appendChild(el);
          elementsToCleanup.push(el);
        }
      }
      el.setAttribute("content", val);
    });

    return () => {
      window.removeEventListener("np_cache_invalidated", fetchOwner);
      elementsToCleanup.forEach((el) => {
        if (el && el.parentNode) el.parentNode.removeChild(el);
      });
    };
  }, []);

  const ownerImg = resolveImageUrl(owner.image, "/pooja-verma.jpg");

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col bg-white text-stone-900 font-sans selection:bg-[#780016] selection:text-white">

      {/* Minimal Editorial Header */}
      <header className="sticky top-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-sm border-b border-stone-200">
        <div className="w-full max-w-6xl mx-auto px-5 sm:px-8 h-16 sm:h-20 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="font-serif text-lg sm:text-xl lg:text-2xl font-semibold tracking-[0.18em] text-[#780016] hover:opacity-80 transition-opacity"
          >
            NARI PEHNAWA
          </Link>

          <nav className="flex items-center gap-5 sm:gap-8 text-xs sm:text-sm">
            <Link
              to="/"
              className="font-medium uppercase tracking-widest text-stone-600 hover:text-[#780016] transition-colors hidden sm:inline-block"
            >
              Home
            </Link>
            <Link
              to="/new-arrivals"
              className="font-medium uppercase tracking-widest text-stone-600 hover:text-[#780016] transition-colors hidden sm:inline-block"
            >
              Collections
            </Link>
            <Link
              to="/new-arrivals"
              className="inline-flex items-center gap-1.5 font-medium uppercase tracking-wider text-[#780016] hover:text-stone-900 border-b border-[#780016] pb-0.5 transition-colors"
            >
              <span>Explore Collection</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </nav>
        </div>
      </header>

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="w-full border-b border-stone-100">
        <div className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-3 flex items-center gap-2 text-xs text-stone-500 overflow-x-auto whitespace-nowrap">
          <Link to="/" className="hover:text-[#780016] transition-colors">Home</Link>
          <ChevronRight className="w-3.5 h-3.5 text-stone-400 flex-shrink-0" />
          <span className="text-stone-900 font-medium">{owner.name} — {owner.role}</span>
        </div>
      </nav>

      <main className="flex-grow w-full">

        {/* Editorial Title Section */}
        <section className="w-full max-w-6xl mx-auto px-5 sm:px-8 pt-12 pb-10 sm:pt-16 sm:pb-14 border-b border-stone-200">
          <div className="max-w-3xl space-y-3">
            <p className="text-[11px] sm:text-xs font-medium uppercase tracking-[0.25em] text-[#780016]">
              The Heart &amp; Heritage of Nari Pehnawa
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-stone-900 leading-tight">
              Meet The {owner.role || "Founder"}
            </h1>
            <p className="font-serif text-base sm:text-lg text-stone-600 font-normal leading-relaxed">
              {owner.tagline}
            </p>
          </div>
        </section>

        {/* Founder Profile & Specifications */}
        <section className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-12 sm:py-16 lg:py-20 border-b border-stone-200">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-start">

            {/* Clean Editorial Portrait */}
            <div className="lg:col-span-4">
              <div className="w-full max-w-[340px] sm:max-w-[380px] lg:max-w-none mx-auto lg:mx-0">
                <div className="overflow-hidden aspect-[3/4] bg-stone-100">
                  <img
                    src={ownerImg}
                    alt={`${owner.name} - ${owner.role}`}
                    className="w-full h-full object-cover object-top"
                    onError={(e) => {
                      if (!e.currentTarget.dataset.triedFallback) {
                        e.currentTarget.dataset.triedFallback = "true";
                        e.currentTarget.src = "/pooja-verma.jpg";
                      }
                    }}
                  />
                </div>
                <div className="pt-4 flex items-baseline justify-between border-b border-stone-200 pb-3">
                  <span className="font-serif text-lg font-semibold text-stone-900">{owner.name}</span>
                  <span className="text-xs uppercase tracking-[0.2em] text-stone-500">{owner.role}</span>
                </div>
              </div>
            </div>

            {/* Founder Essay & Clean Ruled Dossier */}
            <div className="lg:col-span-8 flex flex-col space-y-8">
              <div className="space-y-2">
                <p className="text-xs font-medium uppercase tracking-[0.22em] text-[#780016]">
                  {owner.role || "Founder"}
                </p>
                <h2 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-semibold text-stone-900 tracking-tight">
                  {owner.name}
                </h2>
                <p className="font-serif text-sm sm:text-base italic text-stone-600">
                  The Visionary Behind Handcrafted Indian Elegance
                </p>
                {owner.introduction && (
                  <p className="text-sm sm:text-base text-stone-700 leading-relaxed whitespace-pre-line pt-2">
                    {owner.introduction}
                  </p>
                )}
              </div>

              <blockquote className="pl-5 border-l-2 border-[#780016] py-1">
                <p className="font-serif text-base sm:text-lg text-stone-800 italic leading-relaxed">
                  &ldquo;{owner.quote}&rdquo;
                </p>
                <footer className="text-xs font-medium text-stone-500 uppercase tracking-[0.18em] mt-3">
                  &mdash; {owner.name}, {owner.role}
                </footer>
              </blockquote>

              {owner.description && (
                <div className="space-y-1.5">
                  <h3 className="text-xs uppercase tracking-[0.18em] font-medium text-stone-500">
                    Leadership &amp; Craft Stewardship
                  </h3>
                  <p className="text-sm sm:text-base text-stone-700 leading-relaxed whitespace-pre-line">
                    {owner.description}
                  </p>
                </div>
              )}

              <dl className="border-t border-stone-200 divide-y divide-stone-200">
                {owner.origin && (
                  <div className="py-4 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-8">
                    <dt className="text-xs uppercase tracking-[0.18em] font-medium text-stone-500 sm:w-44 flex-shrink-0">
                      Roots &amp; Heritage
                    </dt>
                    <dd className="text-sm text-stone-900 leading-relaxed">
                      {owner.origin}
                    </dd>
                  </div>
                )}

                {owner.education && (
                  <div className="py-4 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-8">
                    <dt className="text-xs uppercase tracking-[0.18em] font-medium text-stone-500 sm:w-44 flex-shrink-0">
                      Education
                    </dt>
                    <dd className="text-sm text-stone-900 leading-relaxed">
                      {owner.education}
                    </dd>
                  </div>
                )}

                {owner.craft_expertise && (
                  <div className="py-4 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-8">
                    <dt className="text-xs uppercase tracking-[0.18em] font-medium text-stone-500 sm:w-44 flex-shrink-0">
                      Craft Expertise
                    </dt>
                    <dd className="text-sm text-stone-900 leading-relaxed">
                      {owner.craft_expertise}
                    </dd>
                  </div>
                )}

                {owner.core_mission && (
                  <div className="py-4 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-8">
                    <dt className="text-xs uppercase tracking-[0.18em] font-medium text-stone-500 sm:w-44 flex-shrink-0">
                      Core Mission
                    </dt>
                    <dd className="text-sm text-stone-900 leading-relaxed">
                      {owner.core_mission}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

          </div>
        </section>

        {/* Story Narrative Section */}
        <section className="w-full bg-[#FAF8F5] border-b border-stone-200 py-14 sm:py-20">
          <div className="w-full max-w-3xl mx-auto px-5 sm:px-8">
            <div className="space-y-2 mb-10 sm:mb-12">
              <p className="text-xs font-medium uppercase tracking-[0.22em] text-[#780016]">
                Our Heritage &amp; Journey
              </p>
              <h3 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-semibold text-stone-900 tracking-tight">
                {owner.story_title}
              </h3>
              {owner.story_subtitle && (
                <p className="font-serif text-sm sm:text-base italic text-stone-600 pt-1">
                  {owner.story_subtitle}
                </p>
              )}
            </div>

            <div className="space-y-6 text-sm sm:text-base text-stone-700 leading-relaxed">
              {owner.story_paragraphs.map((para, idx) => {
                if (!para || !para.trim()) return null;

                if (idx === 0) {
                  return (
                    <p
                      key={idx}
                      className="first-letter:font-serif first-letter:text-5xl first-letter:font-semibold first-letter:text-[#780016] first-letter:mr-3 first-letter:float-left first-letter:leading-none"
                    >
                      {para}
                    </p>
                  );
                }

                return <p key={idx}>{para}</p>;
              })}

              {owner.vision_quote && (
                <blockquote className="mt-10 pt-6 border-t border-stone-200 pl-5 border-l-2 border-[#780016]">
                  <p className="text-xs uppercase tracking-[0.2em] font-medium text-[#780016] mb-1.5">
                    {owner.vision_title || "Our Guiding Promise"}
                  </p>
                  <p className="font-serif text-base sm:text-lg text-stone-900 italic leading-relaxed">
                    &ldquo;{owner.vision_quote}&rdquo;
                  </p>
                </blockquote>
              )}
            </div>
          </div>
        </section>

        {/* Pillars of Trust — Open Editorial List (No Cards, No Boxes) */}
        {Array.isArray(owner.trust_items) && owner.trust_items.length > 0 && (
          <section className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-14 sm:py-20 border-b border-stone-200">
            <div className="max-w-2xl space-y-2 mb-10 sm:mb-12">
              <p className="text-xs font-medium uppercase tracking-[0.22em] text-[#780016]">
                Founder&apos;s Personal Pledge
              </p>
              <h3 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-semibold text-stone-900 tracking-tight">
                {owner.trust_title || "The Pillars of Uncompromising Trust"}
              </h3>
              {owner.trust_subtitle && (
                <p className="font-serif text-sm sm:text-base italic text-stone-600 pt-1">
                  {owner.trust_subtitle}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-8">
              {owner.trust_items.map((item, idx) => (
                <div key={idx} className="border-t border-stone-200 pt-5 space-y-2">
                  <span className="font-serif text-xs uppercase tracking-[0.2em] text-[#780016]">
                    0{idx + 1}
                  </span>
                  <h4 className="font-serif text-lg sm:text-xl font-semibold text-stone-900 leading-snug">
                    {item.title}
                  </h4>
                  <p className="text-sm text-stone-600 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>

            <p className="mt-10 pt-6 border-t border-stone-200 text-xs sm:text-sm text-stone-600 max-w-3xl leading-relaxed">
              Every order placed on <strong className="text-stone-900 font-semibold">Nari Pehnawa</strong> is individually inspected to founder {owner.name}&apos;s standards before dispatch. We take direct personal accountability for your satisfaction.
            </p>
          </section>
        )}

        {/* Business Philosophy & Company Values (Static) */}
        {Array.isArray(DEFAULT_OWNER_DATA.brand_values) && DEFAULT_OWNER_DATA.brand_values.length > 0 && (
          <section className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-14 sm:py-20 border-b border-stone-200">
            <div className="max-w-2xl space-y-2 mb-10 sm:mb-12">
              <p className="text-xs font-medium uppercase tracking-[0.22em] text-[#780016]">
                Business Philosophy &amp; Company Values
              </p>
              <h3 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-semibold text-stone-900 tracking-tight">
                Principles That Guide Every Collection
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-8">
              {DEFAULT_OWNER_DATA.brand_values.map((val, idx) => (
                <div key={idx} className="border-t border-stone-200 pt-5 space-y-2">
                  <h4 className="font-serif text-lg sm:text-xl font-semibold text-stone-900">
                    {val.title}
                  </h4>
                  <p className="text-sm text-stone-600 leading-relaxed">
                    {val.desc}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Artisan Making Process — Clean Horizontal Progression (No Cards, No Pills) */}
        <section className="w-full bg-[#FAF8F5] border-b border-stone-200 py-14 sm:py-20">
          <div className="w-full max-w-6xl mx-auto px-5 sm:px-8">
            <div className="max-w-2xl space-y-2 mb-10 sm:mb-12">
              <p className="text-xs font-medium uppercase tracking-[0.22em] text-[#780016]">
                Transparent Artisanship
              </p>
              <h3 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-semibold text-stone-900 tracking-tight">
                The Artisan Making Process
              </h3>
              <p className="font-serif text-sm sm:text-base italic text-stone-600 pt-1">
                A transparent glimpse into how every handcrafted Nari Pehnawa silhouette comes to life.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 sm:gap-10">
              {PROCESS_STEPS.map((step, idx) => (
                <div key={idx} className="border-t border-stone-300 pt-5 space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-serif text-2xl text-[#780016] font-normal">
                      {step.step}
                    </span>
                    <span className="text-[11px] uppercase tracking-[0.18em] text-stone-500">
                      {step.phase}
                    </span>
                  </div>
                  <h4 className="font-serif text-base sm:text-lg font-semibold text-stone-900 leading-snug">
                    {step.title}
                  </h4>
                  <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                    {step.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Closing Personal Note & Navigation */}
        <section className="w-full max-w-3xl mx-auto px-5 sm:px-8 py-14 sm:py-20 text-center space-y-6">
          <p className="text-xs uppercase tracking-[0.25em] text-[#780016] font-medium">
            A Personal Note From The Founder
          </p>

          <p className="font-serif text-lg sm:text-xl lg:text-2xl text-stone-800 italic leading-relaxed">
            &ldquo;When you wear a Nari Pehnawa piece, you are not just wearing clothing; you are honoring the sacred hands of rural Indian weavers and carrying forward our generational heritage with pure pride.&rdquo;
          </p>

          <div className="space-y-1 pt-1">
            <p className="font-serif font-semibold text-stone-900 text-lg sm:text-xl">
              &mdash; {owner.name}
            </p>
            <p className="text-xs text-stone-500 uppercase tracking-[0.2em]">
              {owner.role}, Nari Pehnawa
            </p>
          </div>

          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-8">
            <Link
              to="/new-arrivals"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 bg-[#780016] hover:bg-[#5A0010] text-white font-medium text-xs sm:text-sm tracking-wider uppercase transition-colors"
            >
              <span>Shop The Handcrafted Collection</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/"
              className="w-full sm:w-auto inline-flex items-center justify-center px-7 py-3 border border-stone-300 hover:border-stone-900 text-stone-800 font-medium text-xs sm:text-sm tracking-wider uppercase transition-colors"
            >
              Back To Home
            </Link>
          </div>
        </section>

      </main>

      {/* Minimal Editorial Footer */}
      <footer className="w-full bg-stone-50 text-stone-600 border-t border-stone-200 py-10 px-5 sm:px-8">
        <div className="w-full max-w-6xl mx-auto flex flex-col md:grid md:grid-cols-3 gap-6 items-center text-center md:text-left text-xs">
          <div className="space-y-1.5">
            <h4 className="font-serif text-base font-semibold text-stone-900 tracking-[0.18em]">NARI PEHNAWA</h4>
            <p className="text-stone-500 max-w-sm mx-auto md:mx-0 leading-relaxed">
              Founded by {owner.name} &bull; Authentic Indian handlooms, breathable cotton kurtis, and royal festive wear delivered with pride nationwide.
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-6 sm:gap-8 font-medium text-stone-700">
            <Link to="/" className="hover:text-[#780016] transition-colors">Home</Link>
            <Link to="/new-arrivals" className="hover:text-[#780016] transition-colors">New Arrivals</Link>
            <Link to="/category/sale" className="hover:text-[#780016] transition-colors">Sale</Link>
            <Link to="/owner" className="hover:text-[#780016] transition-colors">Founder Story</Link>
          </div>

          <div className="md:text-right text-stone-500 space-y-1">
            <p>&copy; {getIndianYear()} Nari Pehnawa. All Rights Reserved.</p>
            <p className="text-[11px] text-stone-400">Timeless Indian Heritage &bull; Handcrafted with devotion in Uttar Pradesh.</p>
          </div>
        </div>
      </footer>

    </div>
  );
};

export default OwnerPage;
