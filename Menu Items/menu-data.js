const menuData = [
  {
    id: "1",
    title: "Buttermilk pancakes",
    category: "breakfast",
    priceCents: 1599,
    img: "./images/item-1.jpeg",
    desc: "Fluffy buttermilk pancakes, griddled until golden.",
  },
  {
    id: "2",
    title: "Diner double",
    category: "lunch",
    priceCents: 1399,
    img: "./images/item-2.jpeg",
    desc: "A classic double-stack diner burger.",
  },
  {
    id: "3",
    title: "Godzilla milkshake",
    category: "shakes",
    priceCents: 699,
    img: "./images/item-3.jpeg",
    desc: "A rich, creamy hand-spun milkshake.",
  },
  {
    id: "4",
    title: "Country delight",
    category: "breakfast",
    priceCents: 2099,
    img: "./images/item-4.jpeg",
    desc: "A hearty country-style breakfast favorite.",
  },
  {
    id: "5",
    title: "Egg attack",
    category: "lunch",
    priceCents: 2299,
    img: "./images/item-5.jpeg",
    desc: "A satisfying lunch stacked with egg and savory toppings.",
  },
  {
    id: "6",
    title: "Oreo dream",
    category: "shakes",
    priceCents: 1899,
    img: "./images/item-6.jpeg",
    desc: "A cookies-and-cream shake blended to order.",
  },
  {
    id: "7",
    title: "Bacon overflow",
    category: "breakfast",
    priceCents: 899,
    img: "./images/item-7.jpeg",
    desc: "A savory bacon-forward breakfast plate.",
  },
  {
    id: "8",
    title: "American classic",
    category: "lunch",
    priceCents: 1299,
    img: "./images/item-8.jpeg",
    desc: "A timeless American-style lunch.",
  },
  {
    id: "9",
    title: "Quarantine buddy",
    category: "shakes",
    priceCents: 1699,
    img: "./images/item-9.jpeg",
    desc: "A cool, creamy shake blended to order.",
  },
  {
    id: "10",
    title: "Bison steak",
    category: "dinner",
    priceCents: 2299,
    img: "./images/item-10.jpeg",
    desc: "A satisfying bison steak dinner.",
  },
];

if (typeof module !== "undefined" && module.exports) {
  module.exports = menuData;
} else {
  window.ORDER_MENU_DATA = menuData;
}
