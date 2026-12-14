import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { findProduct } from "./data";

export type CartLine = { productId: string; quantity: number };
type CartContextValue = {
  lines: CartLine[];
  count: number;
  subtotal: number;
  location: string;
  setLocation: (location: string) => void;
  add: (productId: string) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
};

const CartContext = createContext<CartContextValue | null>(null);
const CART_STORAGE_KEY = "mana-ruchulu-cart-v1";
const LOCATION_STORAGE_KEY = "mana-ruchulu-location-v1";

function readCart(): CartLine[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter(
      (line): line is CartLine =>
        typeof line?.productId === "string" &&
        Number.isInteger(line?.quantity) &&
        line.quantity > 0 &&
        Boolean(findProduct(line.productId)),
    );
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(readCart);
  const [location, setLocationState] = useState(
    () => localStorage.getItem(LOCATION_STORAGE_KEY) || "",
  );

  const updateLines = useCallback((next: CartLine[]) => {
    setLines(next);
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(next));
  }, []);

  const add = useCallback(
    (productId: string) => {
      if (!findProduct(productId)) return;
      const current = readCart();
      const existing = current.find((line) => line.productId === productId);
      updateLines(
        existing
          ? current.map((line) =>
              line.productId === productId ? { ...line, quantity: line.quantity + 1 } : line,
            )
          : [...current, { productId, quantity: 1 }],
      );
    },
    [updateLines],
  );

  const setQuantity = useCallback(
    (productId: string, quantity: number) => {
      const current = readCart();
      if (quantity <= 0) {
        updateLines(current.filter((line) => line.productId !== productId));
        return;
      }
      updateLines(
        current.map((line) =>
          line.productId === productId ? { ...line, quantity: Math.floor(quantity) } : line,
        ),
      );
    },
    [updateLines],
  );

  const remove = useCallback(
    (productId: string) => updateLines(readCart().filter((line) => line.productId !== productId)),
    [updateLines],
  );

  const setLocation = useCallback((value: string) => {
    setLocationState(value);
    localStorage.setItem(LOCATION_STORAGE_KEY, value);
  }, []);

  const value = useMemo(() => {
    const count = lines.reduce((total, line) => total + line.quantity, 0);
    const subtotal = lines.reduce((total, line) => {
      const product = findProduct(line.productId);
      return total + (product?.price || 0) * line.quantity;
    }, 0);
    return { lines, count, subtotal, location, setLocation, add, setQuantity, remove };
  }, [lines, location, setLocation, add, setQuantity, remove]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used within CartProvider");
  return context;
}
