import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChefHat,
  Clock3,
  Heart,
  Leaf,
  MapPin,
  Minus,
  PackageCheck,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  Utensils,
} from "lucide-react";
import { Link, Navigate, useLocation, useParams, useSearchParams } from "react-router-dom";
import { assetUrl, businessWhatsAppNumber, categories, findProduct, formatPrice, products, type MenuCategory } from "./data";
import {
  Eyebrow,
  OrderSummary,
  ProductCard,
  QuantityControl,
  Reveal,
  SectionHeading,
  Seo,
} from "./components";
import { useCart } from "./store";

const featuredProducts = ["chicken-biryani", "paneer-butter-masala", "crispy-samosa", "butter-chicken", "gulab-jamun", "mango-lassi"]
  .map(findProduct)
  .filter((product) => product !== undefined);

export function HomePage() {
  return (
    <>
      <Seo />
      <main>
        <section className="hero-section">
          <div className="shell hero-layout">
            <div className="hero-copy">
              <Eyebrow><span className="eyebrow-dot" /> A little more care, in every bite</Eyebrow>
              <h1>Good food.<br /><em>Beautifully</em><br />crafted.</h1>
              <p className="hero-description">
                Fresh ingredients, exceptional flavours, and thoughtfully prepared meals delivered to your doorstep.
              </p>
              <div className="hero-actions">
                <Link to="/menu" className="button button-dark">Explore our menu <ArrowUpRight size={16} /></Link>
                <Link to="/menu" className="text-link">Order now <ArrowRight size={16} /></Link>
              </div>
              <div className="hero-footnote">
                <div className="avatar-stack" aria-hidden="true"><span>MR</span><span>♥</span><span>IN</span></div>
                <p><strong>Made with warmth.</strong><br />Served fresh, every time.</p>
              </div>
            </div>
            <div className="hero-art">
              <div className="hero-image-frame">
                <img
                  src={assetUrl("images/hero/kitchen-team.jpg")}
                  alt="Mana Ruchulu kitchen team preparing a meal with fresh ingredients"
                  width="1536"
                  height="1024"
                />
              </div>
              <div className="hero-image-caption"><span>FROM OUR KITCHEN</span><span>HYDERABAD · INDIA</span></div>
              <div className="hero-stamp"><span>GOOD FOOD</span><span>GOOD MOOD</span><Heart size={13} fill="currentColor" /></div>
              <div className="hero-scroll"><ArrowDown size={14} /> SCROLL TO SAVOR</div>
            </div>
          </div>
        </section>

        <section className="promise-strip" aria-label="Our promises">
          <div className="shell promise-inner">
            <span><Leaf size={17} /> Fresh ingredients</span>
            <i />
            <span><ChefHat size={17} /> Thoughtful preparation</span>
            <i />
            <span><ShieldCheck size={17} /> Care in every kitchen</span>
            <i />
            <span><PackageCheck size={17} /> Packed with care</span>
          </div>
        </section>

        <section className="section section-menu">
          <div className="shell">
            <div className="section-topline">
              <SectionHeading
                label="A few good things"
                title="Made to make your day."
                text="From familiar favourites to the little something sweet you’ve been thinking about."
              />
              <Link className="text-link section-all-link" to="/menu">See the full menu <ArrowRight size={16} /></Link>
            </div>
            <div className="product-grid">
              {featuredProducts.map((product, index) => (
                <ProductCard key={product.id} product={product} index={index} />
              ))}
            </div>
          </div>
        </section>

        <section className="philosophy-section">
          <div className="shell philosophy-layout">
            <Reveal className="philosophy-photo">
              <img src={assetUrl("images/hero/kitchen-team.jpg")} alt="The Mana Ruchulu kitchen team cooking together" loading="lazy" width="1536" height="1024" />
              <span className="photo-caption">A little care goes a long way.</span>
            </Reveal>
            <Reveal className="philosophy-copy">
              <Eyebrow>Our philosophy</Eyebrow>
              <h2>Food is more<br />than a <em>meal.</em></h2>
              <p className="lead-copy">It is the pause in a busy day. A familiar flavour. Something made with care, ready when you are.</p>
              <p>At Mana Ruchulu, thoughtful preparation starts with good ingredients and ends with a meal that feels right at home. No fuss. Just food, made with heart.</p>
              <Link to="/about" className="text-link">A little about us <ArrowRight size={16} /></Link>
              <div className="philosophy-note"><Sparkles size={16} /><span>Goodness, made the homestyle way.</span></div>
            </Reveal>
          </div>
        </section>

        <section className="section steps-section">
          <div className="shell">
            <SectionHeading label="Easy as one, two, three" title="A good meal is on its way." centered />
            <div className="steps-grid">
              {[
                { n: "01", icon: <Search size={22} />, title: "Find your favourite", text: "Take a look through our menu and find something that feels just right." },
                { n: "02", icon: <ShoppingBagIcon />, title: "Build your basket", text: "Add dishes you love. Your basket stays here while you browse." },
                { n: "03", icon: <Utensils size={22} />, title: "Send your request", text: "Continue to WhatsApp with your order details. The kitchen confirms availability and final delivery costs." },
              ].map((step) => (
                <Reveal key={step.n} className="step-card">
                  <div className="step-top"><span>{step.n}</span><div className="step-icon">{step.icon}</div></div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        <section className="kitchen-callout">
          <div className="shell kitchen-callout-inner">
            <div><Eyebrow light>From Hyderabad, with care</Eyebrow><h2>Good food, closer<br />to <em>your table.</em></h2></div>
            <div className="kitchen-callout-aside">
              <p>Made in Hyderabad and inspired by the comfort of home. Delivery coverage is confirmed when our service is connected.</p>
              <Link to="/kitchens" className="button button-light">Meet our kitchen <ArrowUpRight size={16} /></Link>
            </div>
            <span className="kitchen-orbit" aria-hidden="true">MR</span>
          </div>
        </section>

        <section className="section reviews-section">
          <div className="shell">
            <SectionHeading label="A note from us" title="Made for your kind of comfort." text="We’re looking forward to hearing what you think. Verified customer reviews will appear here once orders are live." centered />
            <div className="review-placeholder">
              <span className="review-quote">“</span>
              <div className="review-stars" aria-label="Reviews coming soon">✳ &nbsp; ✳ &nbsp; ✳ &nbsp; ✳ &nbsp; ✳</div>
              <p>Our first guest stories are on their way.</p>
              <span>Customer reviews will be added after launch</span>
            </div>
          </div>
        </section>

        <section className="final-cta">
          <div className="shell final-cta-inner">
            <div><Eyebrow light>There’s something good waiting</Eyebrow><h2>Your next favourite<br /><em>meal is waiting.</em></h2></div>
            <Link to="/menu" className="button button-light">Explore the menu <ArrowUpRight size={16} /></Link>
            <span className="cta-flower" aria-hidden="true">✳</span>
          </div>
        </section>
      </main>
    </>
  );
}

function ShoppingBagIcon() {
  return <PackageCheck size={22} />;
}

export function MenuPage() {
  const [params, setParams] = useSearchParams();
  const initialCategory = categories.includes(params.get("category") as MenuCategory)
    ? (params.get("category") as MenuCategory)
    : "All";
  const [category, setCategory] = useState<MenuCategory>(initialCategory);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const nextCategory = categories.includes(params.get("category") as MenuCategory)
      ? (params.get("category") as MenuCategory)
      : "All";
    setCategory(nextCategory);
  }, [params]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory = category === "All" || product.category === category;
      const matchesQuery =
        !normalized ||
        product.name.toLowerCase().includes(normalized) ||
        product.description.toLowerCase().includes(normalized);
      return matchesCategory && matchesQuery;
    });
  }, [category, query]);

  const selectCategory = (value: MenuCategory) => {
    setCategory(value);
    if (value === "All") params.delete("category");
    else params.set("category", value);
    setParams(params, { replace: true });
  };

  return (
    <>
      <Seo />
      <main>
        <PageIntro eyebrow="The menu" title={<>A little something<br /><em>for every mood.</em></>} description="Thoughtful favourites, freshly prepared. Find a new favourite or come back to an old one." />
        <section className="menu-page section">
          <div className="shell">
            <div className="menu-toolbar">
              <div className="category-pills" role="group" aria-label="Filter menu by category">
                {categories.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={category === item ? "category-pill selected" : "category-pill"}
                    aria-pressed={category === item}
                    onClick={() => selectCategory(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <label className="search-field">
                <Search size={17} />
                <span className="sr-only">Search menu</span>
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a favourite…" />
                {query && <button type="button" aria-label="Clear search" onClick={() => setQuery("")}><X size={15} /></button>}
              </label>
            </div>
            <p className="result-count">{filtered.length} {filtered.length === 1 ? "good thing" : "good things"} to choose from</p>
            {filtered.length ? (
              <div className="product-grid">{filtered.map((product, index) => <ProductCard key={product.id} product={product} index={index} />)}</div>
            ) : (
              <div className="empty-search"><Search size={26} /><h2>No matches just yet.</h2><p>Try a different dish or category.</p><button className="text-link" type="button" onClick={() => { setQuery(""); selectCategory("All"); }}>Clear filters <ArrowRight size={16} /></button></div>
            )}
            <div className="service-note"><ShieldCheck size={17} /><span>Prices shown are from the existing menu. Availability, delivery fees, and taxes are not yet connected.</span></div>
          </div>
        </section>
      </main>
    </>
  );
}

export function ProductPage() {
  const { productId = "" } = useParams();
  const product = findProduct(productId);
  const { add } = useCart();
  const [added, setAdded] = useState(false);

  if (!product) return <NotFound />;

  return (
    <>
      <Seo product={product} />
      <main className="section product-page">
        <div className="shell">
          <Link to="/menu" className="back-link"><ArrowLeft size={15} /> Back to menu</Link>
          <div className="product-detail-layout">
            <div className="product-detail-photo">
              <img src={product.image} alt={product.imageAlt} width="900" height="700" />
              <span className="product-category">{product.category}</span>
            </div>
            <div className="product-detail-copy">
              <Eyebrow>From our kitchen</Eyebrow>
              <h1>{product.name}</h1>
              <p className="product-detail-description">{product.description}</p>
              <p className="product-detail-note"><Sparkles size={16} />{product.note}</p>
              <div className="product-detail-price">{formatPrice(product.price)} <small>INR · listed price</small></div>
              <button
                type="button"
                className="button button-dark button-large"
                onClick={() => {
                  add(product.id);
                  setAdded(true);
                  window.setTimeout(() => setAdded(false), 1500);
                }}
              >
                {added ? <><Check size={17} /> Added to basket</> : <>Add to basket <Plus size={17} /></>}
              </button>
              <p className="product-detail-disclaimer">Continue to WhatsApp with your order request. Payment is not processed here.</p>
              <div className="detail-points"><span><Leaf size={16} /> Prepared fresh</span><span><PackageCheck size={16} /> Packed with care</span></div>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

export function AboutPage() {
  return (
    <>
      <Seo />
      <main>
        <PageIntro eyebrow="Our story" title={<>A little care<br />goes a <em>long way.</em></>} description="Mana Ruchulu brings familiar Indian flavours and thoughtful preparation together — with the warmth of a meal made at home." />
        <section className="section about-story">
          <div className="shell about-story-layout">
            <Reveal className="about-story-image"><img src={assetUrl("images/hero/kitchen-team.jpg")} alt="Mana Ruchulu kitchen team preparing a meal" loading="lazy" width="1536" height="1024" /><span>Care in the making</span></Reveal>
            <Reveal className="about-story-copy"><Eyebrow>What matters to us</Eyebrow><h2>Good food starts<br />with <em>good care.</em></h2><p>We believe a memorable meal is more than what is on the plate. It is the ingredients chosen, the attention in the cooking, and the care taken to send it on its way.</p><p>Our menu reflects the familiar dishes we love. Our focus is simple: thoughtful preparation, a consistent experience, and food that feels at home at your table.</p><Link className="text-link" to="/menu">Find something you love <ArrowRight size={16} /></Link></Reveal>
          </div>
        </section>
        <section className="values-section">
          <div className="shell"><SectionHeading label="Our promise" title="A few things we’ll always care about." centered />
            <div className="values-grid">
              {[
                { icon: <Leaf />, title: "Fresh by intention", text: "Thoughtful ingredients are the start of every good meal." },
                { icon: <ChefHat />, title: "Prepared with care", text: "Every dish gets the time and attention it deserves." },
                { icon: <ShieldCheck />, title: "Clean, considered kitchens", text: "We believe good food begins with good kitchen practices." },
                { icon: <Heart />, title: "Made to feel like home", text: "Familiar flavours, served with a little extra warmth." },
              ].map((value, index) => <Reveal key={value.title} className="value-card" delay={index * 70}><div>{value.icon}</div><h3>{value.title}</h3><p>{value.text}</p></Reveal>)}
            </div>
          </div>
        </section>
        <SmallCta />
      </main>
    </>
  );
}

export function KitchensPage() {
  const { location, setLocation } = useCart();
  return (
    <>
      <Seo />
      <main>
        <PageIntro eyebrow="Our kitchen" title={<>Made in Hyderabad.<br /><em>Made with heart.</em></>} description="A cloud kitchen built around the comfort of familiar food and the care of a freshly prepared meal." />
        <section className="section kitchens-page">
          <div className="shell kitchen-detail-grid">
            <Reveal className="kitchen-detail-image"><img src={assetUrl("images/hero/kitchen-team.jpg")} alt="Mana Ruchulu cooks at work in a kitchen" loading="lazy" width="1536" height="1024" /></Reveal>
            <Reveal className="kitchen-detail-card">
              <span className="kitchen-pin"><MapPin size={19} /></span>
              <Eyebrow>Service area</Eyebrow>
              <h2>Hyderabad</h2>
              <p>Our existing business information identifies Hyderabad, Telangana. A street address and live delivery coverage haven’t been provided yet.</p>
              <div className="kitchen-fact"><Clock3 size={17} /><span><b>Listed kitchen hours</b><br />Daily · 10:00 am – 11:00 pm</span></div>
              <div className="kitchen-fact"><MapPin size={17} /><span><b>Delivery coverage</b><br />Area availability must be confirmed at launch.</span></div>
              <label className="location-select-label" htmlFor="kitchen-location">Set your city</label>
              <select id="kitchen-location" value={location} onChange={(event) => setLocation(event.target.value)}>
                <option value="">Choose a city</option><option value="Hyderabad">Hyderabad · coverage to be confirmed</option>
              </select>
              <p className="tiny-note">Selecting a city saves your preference only; it does not check address eligibility.</p>
            </Reveal>
          </div>
        </section>
        <section className="coverage-note"><div className="shell coverage-inner"><PackageCheck size={21} /><p><strong>We’re getting delivery ready.</strong> Connect a verified address and delivery-zone service to show live kitchen coverage.</p></div></section>
      </main>
    </>
  );
}

export function ContactPage() {
  const [submitted, setSubmitted] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const phone = event.currentTarget.elements.namedItem("phone");
    if (phone instanceof HTMLInputElement) {
      const digits = phone.value.replace(/\D/g, "");
      phone.setCustomValidity(
        digits.length < 8 || digits.length > 15 ? "Enter a phone number with 8 to 15 digits." : "",
      );
    }
    if (!event.currentTarget.reportValidity()) return;
    setSubmitted(true);
  };

  return (
    <>
      <Seo />
      <main>
        <PageIntro eyebrow="Get in touch" title={<>We’d love to<br /><em>hear from you.</em></>} description="Questions about the menu, your next meal, or something else? Leave us a note." />
        <section className="section contact-page">
          <div className="shell contact-layout">
            <div className="contact-details">
              <Eyebrow>Say hello</Eyebrow><h2>A real person<br />is just a note away.</h2>
              <p>Reach out directly, or use the form. It is currently a front-end preview and does not send messages.</p>
              <a className="contact-method" href="mailto:info@manaruchulu.com"><span>Email</span><b>info@manaruchulu.com</b><ArrowUpRight size={16} /></a>
              <a className="contact-method" href="tel:+918309282888"><span>Call</span><b>+91 83092 82888</b><ArrowUpRight size={16} /></a>
              <div className="contact-hours"><Clock3 size={17} /><span>Daily, 10:00 am – 11:00 pm<br /><small>Listed business hours</small></span></div>
            </div>
            <div className="contact-form-wrap">
              {submitted ? (
                <div className="form-message" role="status"><Check size={24} /><h2>Thanks for reaching out.</h2><p>This is a demo form, so your message was not sent. Please email or call us directly.</p><button className="text-link" type="button" onClick={() => setSubmitted(false)}>Write another note <ArrowRight size={16} /></button></div>
              ) : (
                <form className="contact-form" onSubmit={submit}>
                  <Eyebrow>A note to our team</Eyebrow>
                  <label>Your name<input name="name" autoComplete="name" required maxLength={100} placeholder="How should we address you?" /></label>
                  <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" /></label>
                  <label>What’s on your mind?<textarea name="message" rows={5} required maxLength={2000} placeholder="Tell us a little about it…" /></label>
                  <button className="button button-dark" type="submit">Review message <ArrowUpRight size={16} /></button>
                  <small>Your message stays in this browser preview and is not transmitted.</small>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}

export function CartPage() {
  const { lines, subtotal, setQuantity, remove } = useCart();
  return (
    <>
      <Seo />
      <main className="section cart-page">
        <div className="shell">
          <PageIntro compact eyebrow="Your basket" title={<>The good stuff,<br /><em>all together.</em></>} description="Have a look at your picks before you continue." />
          {lines.length === 0 ? (
            <div className="empty-cart"><span><ShoppingBagIconLarge /></span><h2>Something’s missing.</h2><p>Your basket is waiting for its first favourite.</p><Link to="/menu" className="button button-dark">Find something lovely <ArrowRight size={16} /></Link></div>
          ) : (
            <div className="cart-layout">
              <div className="cart-lines">
                {lines.map((line) => {
                  const product = findProduct(line.productId);
                  if (!product) return null;
                  return (
                    <article className="cart-line" key={line.productId}>
                      <Link to={`/menu/${product.id}`} className="cart-line-image"><img src={product.image} alt={product.imageAlt} width="160" height="120" /></Link>
                      <div className="cart-line-info"><Eyebrow>{product.category}</Eyebrow><Link to={`/menu/${product.id}`}><h2>{product.name}</h2></Link><span>{formatPrice(product.price)} each</span><button type="button" className="remove-link" onClick={() => remove(product.id)}><Trash2 size={14} /> Remove</button></div>
                      <QuantityControl label={product.name} quantity={line.quantity} onChange={(quantity) => setQuantity(product.id, quantity)} />
                      <strong className="cart-line-total">{formatPrice(product.price * line.quantity)}</strong>
                    </article>
                  );
                })}
              </div>
              <aside className="cart-summary"><OrderSummary /><Link to="/checkout" className="button button-dark button-full">Continue to checkout <ArrowRight size={16} /></Link><p className="preview-disclaimer">Checkout opens a WhatsApp draft. You must send it and receive confirmation; payment is not connected.</p><Link to="/menu" className="text-link"><ArrowLeft size={15} /> Keep browsing</Link></aside>
            </div>
          )}
        </div>
      </main>
    </>
  );
}

type CheckoutDetails = { name: string; email: string; phone: string; address: string; instructions: string };
const previewStorageKey = "mana-ruchulu-checkout-preview-v1";

export function CheckoutPage() {
  const { lines, subtotal, location, setLocation } = useCart();
  const [details, setDetails] = useState<CheckoutDetails>({ name: "", email: "", phone: "", address: "", instructions: "" });

  if (!lines.length) return <Navigate to="/cart" replace />;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const phone = event.currentTarget.elements.namedItem("phone");
    if (phone instanceof HTMLInputElement) {
      const digits = phone.value.replace(/\D/g, "");
      phone.setCustomValidity(
        digits.length < 8 || digits.length > 15 ? "Enter a phone number with 8 to 15 digits." : "",
      );
    }
    if (!event.currentTarget.reportValidity()) return;
    const itemLines = lines.flatMap((line) => {
      const product = findProduct(line.productId);
      return product
        ? [`- ${product.name} × ${line.quantity} — ${formatPrice(product.price * line.quantity)}`]
        : [];
    });
    const message = [
      "Hello Mana Ruchulu, I would like to place an order request.",
      "",
      `Name: ${details.name}`,
      `Phone: ${details.phone}`,
      `Email: ${details.email}`,
      `Delivery area: ${location}`,
      `Address: ${details.address}`,
      details.instructions ? `Instructions: ${details.instructions}` : "",
      "",
      "Items:",
      ...itemLines,
      `Listed subtotal: ${formatPrice(subtotal)}`,
      "Please confirm item availability, delivery coverage, delivery charges, taxes, and the final amount.",
      "This is an order request, not a confirmed order. Please reply to confirm.",
    ].filter(Boolean).join("\n");
    window.location.assign(
      `https://wa.me/${businessWhatsAppNumber}?text=${encodeURIComponent(message)}`,
    );
  };

  const update = (key: keyof CheckoutDetails, value: string) => setDetails((current) => ({ ...current, [key]: value }));

  return (
    <>
      <Seo />
      <main className="section checkout-page">
        <div className="shell">
          <Link to="/cart" className="back-link"><ArrowLeft size={15} /> Back to basket</Link>
          <PageIntro compact eyebrow="WhatsApp order request" title={<>A few details,<br /><em>then a look over.</em></>} description="Continue to WhatsApp with a prefilled order request. Review it there and press Send; your order is not confirmed until the kitchen replies." />
          <div className="checkout-layout">
            <form className="checkout-form" onSubmit={submit}>
              <div className="checkout-form-heading"><span>01</span><div><h2>Your details</h2><p>These details are included in the WhatsApp draft.</p></div></div>
              <label>Full name<input required autoComplete="name" maxLength={100} value={details.name} onChange={(event) => update("name", event.target.value)} placeholder="Name on the door" /></label>
              <div className="form-row"><label>Email address<input type="email" required autoComplete="email" maxLength={254} value={details.email} onChange={(event) => update("email", event.target.value)} placeholder="you@example.com" /></label><label>Phone<input name="phone" type="tel" required autoComplete="tel" maxLength={24} value={details.phone} onChange={(event) => { event.currentTarget.setCustomValidity(""); update("phone", event.currentTarget.value); }} placeholder="+91 00000 00000" /></label></div>
              <div className="checkout-form-heading second"><span>02</span><div><h2>Where to?</h2><p>Your address is shared with WhatsApp to prefill the draft; it reaches the business if you press Send.</p></div></div>
              <label>City<select required value={location} onChange={(event) => setLocation(event.target.value)}><option value="">Choose your city</option><option value="Hyderabad">Hyderabad · service coverage not confirmed</option></select></label>
              <label>Delivery address<input required autoComplete="street-address" maxLength={200} value={details.address} onChange={(event) => update("address", event.target.value)} placeholder="House, street, and area" /></label>
              <label>Anything we should know? <span className="optional">(optional)</span><textarea rows={3} maxLength={500} value={details.instructions} onChange={(event) => update("instructions", event.target.value)} placeholder="A nearby landmark, gate note, or something else…" /></label>
              <button className="button button-dark button-large" type="submit">Continue to WhatsApp <ArrowRight size={16} /></button>
              <p className="checkout-note"><ShieldCheck size={16} /> Your details are shared with WhatsApp to prefill the message. The message is sent to the business only if you press Send; wait for the kitchen to confirm. Payment is not processed here.</p>
            </form>
            <aside className="checkout-aside"><OrderSummary /><div className="checkout-secure-note"><ShieldCheck size={17} /><span>No payment details requested.<br /><b>Payments are not connected.</b></span></div></aside>
          </div>
        </div>
      </main>
    </>
  );
}

export function ConfirmationPage() {
  const location = useLocation();
  const isPreview = (location.state as { preview?: boolean } | null)?.preview === true;
  const [preview, setPreview] = useState<{ details: CheckoutDetails; location: string; lines: { productId: string; quantity: number }[]; subtotal: number } | null>(null);

  useEffect(() => {
    if (!isPreview) return;
    try {
      const raw = sessionStorage.getItem(previewStorageKey);
      if (raw) setPreview(JSON.parse(raw));
    } catch {
      setPreview(null);
    }
  }, [isPreview]);

  if (!isPreview || !preview) {
    return <><Seo /><main className="section"><div className="shell empty-cart"><span><ShoppingBagIconLarge /></span><h1>No preview to show.</h1><p>Build a basket and fill in the checkout preview to see it here.</p><Link className="button button-dark" to="/menu">Browse the menu <ArrowRight size={16} /></Link></div></main></>;
  }

  return (
    <>
      <Seo />
      <main className="section confirmation-page">
        <div className="shell confirmation-shell">
          <div className="confirmation-check"><Check size={25} /></div>
          <Eyebrow>Preview saved in this browser</Eyebrow>
          <h1>This is a preview,<br /><em>not an order.</em></h1>
          <p className="confirmation-lead">Your details and basket were used to show the checkout summary. Nothing has been sent to Mana Ruchulu and no payment was taken.</p>
          <div className="confirmation-card">
            <div><span>Name</span><strong>{preview.details.name}</strong></div>
            <div><span>Email</span><strong>{preview.details.email}</strong></div>
            <div><span>Area</span><strong>{preview.location || "Not selected"}</strong></div>
            <div><span>Address</span><strong>{preview.details.address}</strong></div>
            <div className="confirmation-items"><span>Items</span>{preview.lines.map((line) => { const product = findProduct(line.productId); return product ? <strong key={line.productId}>{product.name} × {line.quantity}</strong> : null; })}</div>
            <div className="confirmation-total"><span>Listed subtotal</span><strong>{formatPrice(preview.subtotal)}</strong></div>
          </div>
          <Link to="/menu" className="button button-dark">Back to menu <ArrowRight size={16} /></Link>
        </div>
      </main>
    </>
  );
}

export function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const privacy = kind === "privacy";
  return (
    <>
      <Seo />
      <main>
        <PageIntro
          eyebrow={privacy ? "Privacy" : "Terms"}
          title={privacy
            ? <>Your information,<br /><em>handled with care.</em></>
            : <>A clear note<br /><em>before you browse.</em></>}
          description="Checkout can prepare a WhatsApp order request. Orders and payments still require business confirmation."
        />
        <section className="section legal-page">
          <div className="shell legal-copy">
            <Eyebrow>{privacy ? "Preview data" : "Demo limitations"}</Eyebrow>
            <h2>{privacy ? "What this demo stores" : "What this site does not do"}</h2>
            <p>{privacy
              ? "Your cart and selected city are stored in local browser storage. When you continue from checkout, the details you entered and your basket are included in a WhatsApp link request to prefill a message addressed to the business number shown on this site. WhatsApp receives that link data even if you do not press Send; the message itself is sent to the business only if you press Send. WhatsApp handles this information under its own privacy terms."
              : "This site does not automatically submit or confirm orders, take payment, calculate live delivery costs, check address coverage, or send contact-form messages. Checkout opens WhatsApp with a prefilled order request; you must press Send, and the kitchen must confirm the order."}</p>
            <p>{privacy
              ? "The Mana Ruchulu site does not submit checkout details to its own backend. Continuing to WhatsApp shares the prefilled data with WhatsApp. Clear this browser’s site storage to remove saved cart and location preferences."
              : "Prices, business details, location hours, and menu availability should be confirmed by Mana Ruchulu before launch. A verified privacy policy, order terms, and service details should replace this note before the site goes live."}</p>
            <Link to="/contact" className="text-link">Contact the team <ArrowRight size={16} /></Link>
          </div>
        </section>
      </main>
    </>
  );
}

export function NotFound() {
  return <><Seo /><main className="section"><div className="shell empty-cart"><span><Search size={25} /></span><Eyebrow>Page not found</Eyebrow><h1>This page wandered<br /><em>off the menu.</em></h1><Link to="/" className="button button-dark">Go to the home page <ArrowRight size={16} /></Link></div></main></>;
}

function PageIntro({ eyebrow, title, description, compact = false }: { eyebrow: string; title: ReactNode; description: string; compact?: boolean }) {
  return (
    <section className={`page-intro ${compact ? "page-intro-compact" : ""}`}>
      <div className="shell page-intro-inner"><Eyebrow>{eyebrow}</Eyebrow><h1>{title}</h1><p>{description}</p><span className="intro-flower" aria-hidden="true">✳</span></div>
    </section>
  );
}

function SmallCta() {
  return <section className="small-cta"><div className="shell small-cta-inner"><div><Eyebrow light>Good food, whenever you’re ready</Eyebrow><h2>Something familiar<br />is waiting.</h2></div><Link to="/menu" className="button button-light">Browse the menu <ArrowUpRight size={16} /></Link></div></section>;
}

function ShoppingBagIconLarge() {
  return <ShoppingBagLarge />;
}

function ShoppingBagLarge() {
  return <span aria-hidden="true"><PackageCheck size={28} /></span>;
}
