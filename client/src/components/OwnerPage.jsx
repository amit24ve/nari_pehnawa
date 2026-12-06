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
  quote: "My dream has always been to bring the royal elegance of authentic Indian handlooms into everyday life — handcrafted for women, by women, with uncompromised fabric purity, honest pricing, and genuine trust.",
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
            setOwner((prev) => ({
              ...prev,
              ...data,
              role: data.role || prev.role || "Founder",
              trust_title:
                data.trust_title && data.trust_title.replace(/[^\x00-\x7F]/g, "").trim().length > 3
                  ? data.trust_title.replace(/[^\x00-\x7F]/g, "").replace(/\|\s*$/, "").trim()
                  : "The Pillars of Uncompromising Trust",
              tagline:
                data.tagline && !data.tagline.includes("Tadka")
                  ? data.tagline
                  : "Timeless Indian Heritage • Handcrafted Luxury Ethnic Wear",
              story_paragraphs:
                Array.isArray(data.story_paragraphs) && data.story_paragraphs.length > 0
                  ? data.story_paragraphs
                  : prev.story_paragraphs,
              trust_items:
                Array.isArray(data.trust_items) && data.trust_items.length > 0
                  ? data.trust_items
                  : prev.trust_items,
              brand_values:
                Array.isArray(data.brand_values) && data.brand_values.length > 0
                  ? data.brand_values
                  : prev.brand_values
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
    const onInvalidate = () => fetchOwner();
    window.addEventListener("np_cache_invalidated", onInvalidate);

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
      window.removeEventListener("np_cache_invalidated", onInvalidate);
      elementsToCleanup.forEach((el) => {
        if (el && el.parentNode) el.parentNode.removeChild(el);
      });
    };
  }, []);

  const ownerImg = resolveImageUrl(owner.image, "/pooja-verma.jpg", owner.updated_at);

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

        {/* Founder Profile: Image Left (Desktop) / Top (Mobile), Intro + Thoughts + Description Right / Below */}
        <section className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-10 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 sm:gap-10 lg:gap-16 items-start">

            {/* 1. Owner Profile Image */}
            <div className="md:col-span-5">
              <div className="w-full max-w-xs sm:max-w-sm md:max-w-none mx-auto md:mx-0">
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
              </div>
            </div>

            {/* 2. Owner Introduction + 3. Owner Thoughts + 4. Owner Description */}
            <div className="md:col-span-7 flex flex-col space-y-8 w-full min-w-0">
              {/* Introduction */}
              <div className="space-y-2 border-b border-stone-200 pb-6">
                <p className="text-xs font-medium uppercase tracking-[0.22em] text-[#780016]">
                  {owner.role || "Founder"}
                </p>
                <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-semibold text-stone-900 tracking-tight leading-tight">
                  {owner.name}
                </h1>
                {owner.tagline && (
                  <p className="font-serif text-sm sm:text-base italic text-stone-600 leading-relaxed pt-1">
                    {owner.tagline}
                  </p>
                )}
              </div>

              {/* Thoughts / Personal Message */}
              {owner.quote && (
                <blockquote className="pl-5 border-l-2 border-[#780016] py-1">
                  <p className="text-[11px] uppercase tracking-[0.2em] font-medium text-[#780016] mb-2">
                    Founder&apos;s Thoughts
                  </p>
                  <p className="font-serif text-base sm:text-lg lg:text-xl text-stone-800 italic leading-relaxed">
                    &ldquo;{owner.quote}&rdquo;
                  </p>
                </blockquote>
              )}

              {/* Owner Description */}
              <div className="space-y-4 pt-2">
                {owner.story_title && (
                  <h2 className="font-serif text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight">
                    {owner.story_title}
                  </h2>
                )}
                {owner.story_subtitle && (
                  <p className="font-serif text-sm italic text-stone-600">
                    {owner.story_subtitle}
                  </p>
                )}
                <div className="space-y-4 text-sm sm:text-base text-stone-700 leading-relaxed">
                  {owner.story_paragraphs.map((para, idx) => {
                    if (!para || !para.trim()) return null;
                    return <p key={idx}>{para}</p>;
                  })}
                </div>
              </div>

              {/* Clean Text Navigation Links */}
              <div className="pt-4 border-t border-stone-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
                <Link
                  to="/new-arrivals"
                  className="inline-flex items-center justify-center gap-2 px-7 py-3 bg-[#780016] hover:bg-[#5A0010] text-white font-medium text-xs sm:text-sm tracking-wider uppercase transition-colors"
                >
                  <span>Shop The Collection</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/"
                  className="inline-flex items-center justify-center px-7 py-3 border border-stone-300 hover:border-stone-900 text-stone-800 font-medium text-xs sm:text-sm tracking-wider uppercase transition-colors"
                >
                  Back To Home
                </Link>
              </div>
            </div>

          </div>
        </section>

      </main>

      {/* Minimal Editorial Footer */}
      <footer className="w-full bg-stone-50 text-stone-600 border-t border-stone-200 py-10 px-5 sm:px-8">
        <div className="w-full max-w-6xl mx-auto flex flex-col md:grid md:grid-cols-3 gap-6 items-center text-center md:text-left text-xs">
          <div className="space-y-1.5">
            <h4 className="font-serif text-base font-semibold text-stone-900 tracking-[0.18em]">NARI PEHNAWA</h4>
            <p className="text-stone-500 max-w-sm mx-auto md:mx-0 leading-relaxed">
              Founded by {owner.name} &bull; Authentic Indian handlooms, breathable cotton kurtis, and royal festive wear delivered nationwide.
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
            <p className="text-[11px] text-stone-400">Sultanpur, Uttar Pradesh, India</p>
          </div>
        </div>
      </footer>

    </div>
  );
};

export default OwnerPage;
