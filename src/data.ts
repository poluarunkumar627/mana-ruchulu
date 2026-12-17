export type Category = "Starters" | "Mains" | "Desserts" | "Drinks";

export type Product = {
  id: string;
  name: string;
  description: string;
  category: Category;
  price: number;
  image: string;
  imageAlt: string;
  note: string;
};

export const assetUrl = (path: string) =>
  `${import.meta.env.BASE_URL}${path.replace(/^\/+/, "")}`;

export const businessWhatsAppNumber = "918309282888";

export const products: Product[] = [
  {
    id: "crispy-samosa",
    name: "Crispy Samosa",
    description: "Golden pastry with a warmly spiced potato filling.",
    category: "Starters",
    price: 99,
    image: assetUrl("images/dishes/samosa.jpg"),
    imageAlt: "Golden crispy samosas served fresh",
    note: "A familiar favourite, made for sharing.",
  },
  {
    id: "vegetable-pakora",
    name: "Vegetable Pakora",
    description: "Crisp mixed vegetable fritters, made to enjoy with chutney.",
    category: "Starters",
    price: 149,
    image: assetUrl("images/dishes/pakora.jpg"),
    imageAlt: "Freshly fried vegetable pakora",
    note: "A comforting, crunchy start.",
  },
  {
    id: "chicken-biryani",
    name: "Chicken Biryani",
    description: "Fragrant basmati rice layered with tender chicken.",
    category: "Mains",
    price: 349,
    image: assetUrl("images/dishes/biryani.jpg"),
    imageAlt: "Aromatic chicken biryani with basmati rice",
    note: "A signature comfort meal.",
  },
  {
    id: "butter-chicken",
    name: "Butter Chicken",
    description: "Tender chicken in a rich, creamy tomato curry.",
    category: "Mains",
    price: 299,
    image: assetUrl("images/dishes/curry.jpg"),
    imageAlt: "Butter chicken in a creamy tomato sauce",
    note: "Slow comfort, spoon after spoon.",
  },
  {
    id: "paneer-butter-masala",
    name: "Paneer Butter Masala",
    description: "Soft paneer in a gently spiced tomato gravy.",
    category: "Mains",
    price: 249,
    image: assetUrl("images/dishes/paneer.jpg"),
    imageAlt: "Paneer butter masala in a rich sauce",
    note: "A vegetarian table favourite.",
  },
  {
    id: "gulab-jamun",
    name: "Gulab Jamun",
    description: "Soft milk dumplings finished in fragrant sugar syrup.",
    category: "Desserts",
    price: 129,
    image: assetUrl("images/dishes/gulab-jamun.jpg"),
    imageAlt: "Gulab jamun finished in syrup",
    note: "A little sweetness to end on.",
  },
  {
    id: "rice-kheer",
    name: "Rice Kheer",
    description: "Creamy rice pudding with delicate cardamom notes.",
    category: "Desserts",
    price: 149,
    image: assetUrl("images/dishes/kheer.jpg"),
    imageAlt: "Traditional creamy rice kheer",
    note: "Made for a slower moment.",
  },
  {
    id: "mango-lassi",
    name: "Mango Lassi",
    description: "A refreshing yoghurt drink blended with mango.",
    category: "Drinks",
    price: 99,
    image: assetUrl("images/dishes/mango-lassi.jpg"),
    imageAlt: "Chilled mango lassi",
    note: "A cool companion to your meal.",
  },
  {
    id: "masala-chai",
    name: "Masala Chai",
    description: "Indian tea simmered with milk and warming spices.",
    category: "Drinks",
    price: 79,
    image: assetUrl("images/dishes/masala-chai.jpg"),
    imageAlt: "A freshly brewed cup of masala chai",
    note: "A warm pause, any time of day.",
  },
];

export const categories = ["All", "Starters", "Mains", "Desserts", "Drinks"] as const;
export type MenuCategory = (typeof categories)[number];

export const formatPrice = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);

export const findProduct = (id: string) => products.find((product) => product.id === id);
