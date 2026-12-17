import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Clock3,
  Instagram,
  Leaf,
  MapPin,
  Menu as MenuIcon,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  X,
} from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { assetUrl, findProduct, formatPrice, type Product } from "./data";
import { useCart } from "./store";

const pageMeta: Record<string, { title: string; description: string }> = {
  "/": {
    title: "Mana Ruchulu | Good Food, Beautifully Crafted",
    description:
      "Fresh, homestyle Indian food, thoughtfully prepared by Mana Ruchulu and delivered to your doorstep.",
  },
  "/menu": {
    title: "Our Menu | Mana Ruchulu",
    description: "Explore freshly prepared Indian favourites, desserts, and drinks from Mana Ruchulu.",
  },
  "/about": {
    title: "Our Story | Mana Ruchulu",
    description: "Learn about the care and homestyle cooking behind Mana Ruchulu.",
  },
  "/kitchens": {
    title: "Our Kitchen | Mana Ruchulu",
    description: "Find Mana Ruchulu's Hyderabad service area, kitchen hours, and delivery information.",
  },
  "/contact": {
    title: "Contact | Mana Ruchulu",
    description: "Get in touch with the Mana Ruchulu team in Hyderabad.",
  },
  "/cart": { title: "Your Cart | Mana Ruchulu", description: "Review your Mana Ruchulu basket." },
  "/checkout": {
    title: "Order via WhatsApp | Mana Ruchulu",
    description: "Review your order request and continue to WhatsApp to contact Mana Ruchulu.",
  },
  "/confirmation": {
    title: "Order Preview | Mana Ruchulu",
    description: "Your demo checkout summary from Mana Ruchulu.",
  },
  "/privacy": { title: "Privacy | Mana Ruchulu", description: "Privacy information for Mana Ruchulu." },
  "/terms": { title: "Terms | Mana Ruchulu", description: "Terms information for Mana Ruchulu." },
};

export function Seo({ product }: { product?: Product }) {
  const { pathname } = useLocation();

  useEffect(() => {
    const meta = product
      ? {
          title: `${product.name} | Mana Ruchulu`,
          description: product.description,
        }
      : pageMeta[pathname] || {
          title: "Mana Ruchulu | Good Food, Beautifully Crafted",
          description: "Fresh, homestyle food from Mana Ruchulu.",
        };
    document.title = meta.title;
    let description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!description) {
      description = document.createElement("meta");
      description.name = "description";
      document.head.appendChild(description);
    }
    description.content = meta.description;

    const setOpenGraph = (property: string, content: string) => {
      let tag = document.querySelector<HTMLMetaElement>(`meta[property="${property}"]`);
      if (!tag) {
        tag = document.createElement("meta");
        tag.setAttribute("property", property);
        document.head.appendChild(tag);
      }
      tag.content = content;
    };

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    const routePath = pathname === "/" ? "" : pathname.replace(/^\/+/, "");
    canonical.href = new URL(`${import.meta.env.BASE_URL}${routePath}`, window.location.origin).href;
    setOpenGraph("og:title", meta.title);
    setOpenGraph("og:description", meta.description);
    setOpenGraph("og:url", canonical.href);
    setOpenGraph(
      "og:image",
      new URL(product?.image || assetUrl("images/hero/hero1.jpg"), window.location.origin).href,
    );
    const setTwitter = (name: string, content: string) => {
      let tag = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
      if (!tag) {
        tag = document.createElement("meta");
        tag.name = name;
        document.head.appendChild(tag);
      }
      tag.content = content;
    };
    setTwitter("twitter:card", "summary_large_image");
    setTwitter("twitter:title", meta.title);
    setTwitter("twitter:description", meta.description);
    setTwitter(
      "twitter:image",
      new URL(product?.image || assetUrl("images/hero/hero1.jpg"), window.location.origin).href,
    );

    const jsonLd = product
      ? {
          "@context": "https://schema.org",
          "@type": "Product",
          name: product.name,
          description: product.description,
          image: new URL(product.image, window.location.origin).href,
          brand: { "@type": "Brand", name: "Mana Ruchulu" },
          offers: { "@type": "Offer", priceCurrency: "INR", price: product.price },
        }
      : pathname === "/"
        ? {
            "@context": "https://schema.org",
            "@type": "FoodEstablishment",
            name: "Mana Ruchulu",
            servesCuisine: "Indian",
            telephone: "+91 83092 82888",
            openingHours: "Mo-Su 10:00-23:00",
            url: canonical.href,
          }
        : null;

    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.appendChild(robots);
    }
    const isKnownPath =
      pathname === "/" ||
      ["/about", "/cart", "/checkout", "/confirmation", "/contact", "/kitchens", "/menu", "/privacy", "/terms"].includes(pathname) ||
      Boolean(product) ||
      pathname.startsWith("/menu/") && Boolean(findProduct(pathname.slice("/menu/".length)));
    const shouldIndex = isKnownPath && !["/cart", "/checkout", "/confirmation"].includes(pathname);
    robots.content = shouldIndex ? "index, follow" : "noindex, nofollow";

    document.getElementById("page-jsonld")?.remove();
    if (jsonLd) {
      const script = document.createElement("script");
      script.id = "page-jsonld";
      script.type = "application/ld+json";
      script.textContent = JSON.stringify(jsonLd);
      document.head.appendChild(script);
    }
    return () => document.getElementById("page-jsonld")?.remove();
  }, [pathname, product]);

  return null;
}

export function Header() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const { count, location, setLocation } = useCart();
  const { pathname } = useLocation();
  const navItems = [
    { to: "/", label: "Home", end: true },
    { to: "/menu", label: "Our menu" },
    { to: "/about", label: "Our story" },
    { to: "/kitchens", label: "Our kitchen" },
    { to: "/contact", label: "Contact" },
  ];

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 24);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setLocationOpen(false);
  }, [pathname]);

  return (
    <>
      <div className="topline">
        <div className="shell topline-inner">
          <span>Thoughtful food, made fresh in Hyderabad</span>
          <button
            type="button"
            className="location-trigger"
            onClick={() => setLocationOpen((open) => !open)}
            aria-expanded={locationOpen}
          >
            <MapPin size={13} />
            {location || "Choose your area"}
            <ChevronDown size={12} />
          </button>
        </div>
        {locationOpen && (
          <div className="location-popover">
            <p className="eyebrow">Delivery area</p>
            <label htmlFor="header-location">Select your city</label>
            <select
              id="header-location"
              value={location}
              onChange={(event) => {
                setLocation(event.target.value);
                setLocationOpen(false);
              }}
            >
              <option value="">Choose an area</option>
              <option value="Hyderabad">Hyderabad · coverage to be confirmed</option>
            </select>
            <small>Live address coverage will be available when delivery service is connected.</small>
          </div>
        )}
      </div>
      <header className={`site-header ${scrolled ? "is-scrolled" : ""}`}>
        <div className="shell header-inner">
          <Link className="brand" to="/" aria-label="Mana Ruchulu home">
            <span className="brand-mark">m<span>.</span></span>
            <span className="brand-name">mana ruchulu<small>HOMESTYLE, HEARTFELT</small></span>
          </Link>
          <nav className={`main-nav ${menuOpen ? "is-open" : ""}`} aria-label="Main navigation">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
              </NavLink>
            ))}
            <Link className="mobile-order button button-dark" to="/menu">
              Order now <ArrowUpRight size={15} />
            </Link>
          </nav>
          <div className="header-actions">
            <Link className="cart-link" to="/cart" aria-label={`Cart, ${count} items`}>
              <ShoppingBag size={19} strokeWidth={1.7} />
              <span>Cart</span>
              <b>{count}</b>
            </Link>
            <Link className="button button-dark header-order" to="/menu">
              Order now <ArrowUpRight size={15} />
            </Link>
            <button
              type="button"
              className="menu-toggle"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X size={21} /> : <MenuIcon size={21} />}
            </button>
          </div>
        </div>
      </header>
    </>
  );
}

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="shell">
        <div className="footer-main">
          <div className="footer-brand">
            <Link className="brand brand-light" to="/">
              <span className="brand-mark">m<span>.</span></span>
              <span className="brand-name">mana ruchulu<small>HOMESTYLE, HEARTFELT</small></span>
            </Link>
            <p>Food that feels like home, prepared with care and delivered with love.</p>
            <div className="footer-social" aria-hidden="true"><Instagram size={18} /></div>
            <small className="social-note">Social profiles will be linked at launch.</small>
          </div>
          <div className="footer-column">
            <h3>Explore</h3>
            <Link to="/menu">Our menu</Link>
            <Link to="/about">Our story</Link>
            <Link to="/kitchens">Our kitchen</Link>
            <Link to="/contact">Contact</Link>
          </div>
          <div className="footer-column">
            <h3>From the kitchen</h3>
            <Link to="/menu?category=Mains">Rice & curries</Link>
            <Link to="/menu?category=Starters">Small plates</Link>
            <Link to="/menu?category=Desserts">Something sweet</Link>
            <Link to="/menu?category=Drinks">Drinks</Link>
          </div>
          <div className="footer-column">
            <h3>Say hello</h3>
            <a href="tel:+918309282888">+91 83092 82888</a>
            <a href="mailto:info@manaruchulu.com">info@manaruchulu.com</a>
            <span>Hyderabad, Telangana</span>
            <span>Daily, 10:00 am – 11:00 pm</span>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 Mana Ruchulu. Made with care.</span>
          <div><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link></div>
          <span className="footer-note">WhatsApp order requests; payments are not connected.</span>
        </div>
      </div>
    </footer>
  );
}

export function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.classList.add("is-visible");
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          node.classList.add("is-visible");
          observer.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

export function Eyebrow({ children, light = false }: { children: ReactNode; light?: boolean }) {
  return <p className={`eyebrow ${light ? "eyebrow-light" : ""}`}>{children}</p>;
}

export function ProductCard({ product, index = 0 }: { product: Product; index?: number }) {
  const { add } = useCart();
  const [added, setAdded] = useState(false);

  const handleAdd = () => {
    add(product.id);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1300);
  };

  return (
    <Reveal className="product-card" delay={index * 70}>
      <Link to={`/menu/${product.id}`} className="product-image-link" aria-label={`View ${product.name}`}>
        <img
          className="product-image"
          src={product.image}
          alt={product.imageAlt}
          loading="lazy"
          decoding="async"
          width="640"
          height="480"
        />
        <span className="product-category">{product.category}</span>
        <span className="product-view"><ArrowUpRight size={17} /></span>
      </Link>
      <div className="product-details">
        <div>
          <Link to={`/menu/${product.id}`} className="product-name">{product.name}</Link>
          <p>{product.description}</p>
        </div>
        <div className="product-buy-row">
          <strong>{formatPrice(product.price)}</strong>
          <button
            type="button"
            className={`add-button ${added ? "added" : ""}`}
            onClick={handleAdd}
            aria-label={`Add ${product.name} to cart`}
          >
            {added ? <Check size={17} /> : <Plus size={17} />}
            <span>{added ? "Added" : "Add"}</span>
          </button>
        </div>
      </div>
    </Reveal>
  );
}

export function QuantityControl({
  quantity,
  onChange,
  label,
}: {
  quantity: number;
  onChange: (quantity: number) => void;
  label: string;
}) {
  return (
    <div className="quantity-control" aria-label={`${label} quantity`}>
      <button type="button" onClick={() => onChange(quantity - 1)} aria-label={`Remove one ${label}`}>
        <Minus size={14} />
      </button>
      <span aria-live="polite">{quantity}</span>
      <button type="button" onClick={() => onChange(quantity + 1)} aria-label={`Add one ${label}`}>
        <Plus size={14} />
      </button>
    </div>
  );
}

export function SectionHeading({
  label,
  title,
  text,
  centered = false,
}: {
  label: string;
  title: string;
  text?: string;
  centered?: boolean;
}) {
  return (
    <div className={`section-heading ${centered ? "centered" : ""}`}>
      <Eyebrow>{label}</Eyebrow>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
    </div>
  );
}

export function OrderSummary() {
  const { lines, count, subtotal } = useCart();
  return (
    <div className="order-summary">
      <div className="summary-title"><h2>Order summary</h2><span>{count} items</span></div>
      {lines.map((line) => {
        const product = findProduct(line.productId);
        if (!product) return null;
        return (
          <div key={line.productId} className="summary-line">
            <span>{product.name} <i>× {line.quantity}</i></span>
            <strong>{formatPrice(product.price * line.quantity)}</strong>
          </div>
        );
      })}
      <div className="summary-line"><span>Delivery</span><span className="muted">Confirm via WhatsApp</span></div>
      <div className="summary-total"><span>Subtotal</span><strong>{formatPrice(subtotal)}</strong></div>
      <small>Delivery, taxes, and availability are confirmed by the kitchen via WhatsApp.</small>
    </div>
  );
}

export const icons = { ArrowDown, ArrowRight, Check, Clock3, Leaf, MapPin, Minus, Plus, ShieldCheck, ShoppingBag, Sparkles };
