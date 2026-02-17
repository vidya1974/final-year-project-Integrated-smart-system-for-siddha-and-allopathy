// Product Data
const products = [
  { 
    id: 1, 
    name: "Paracetamol 500mg", 
    brand: "Generic", 
    price: 25.50, 
    img: "https://5.imimg.com/data5/SELLER/Default/2022/9/II/QY/GL/13659046/paracetamol-tablet-500x500.jpg",
    description: "For relief of mild to moderate pain and fever",
    allergies: ["Paracetamol"],
    category: "Pain Relief"
  },
  { 
    id: 2, 
    name: "Ibuprofen 400mg", 
    brand: "Generic", 
    price: 35.00, 
    img: "https://5.imimg.com/data5/SELLER/Default/2021/12/II/EA/TO/13659046/ibuprofen-tablets-500x500.jpg",
    description: "For relief of pain, fever, and inflammation",
    allergies: ["Ibuprofen", "Aspirin"],
    category: "Pain Relief"
  },
  { 
    id: 3, 
    name: "Cetirizine 10mg", 
    brand: "Zyrtec", 
    price: 45.00, 
    img: "https://5.imimg.com/data5/SELLER/Default/2021/7/II/VA/II/13659046/cetirizine-10-mg-tablet-500x500.jpg",
    description: "Antihistamine for allergy relief",
    allergies: ["Cetirizine"],
    category: "Allergy"
  },
  { 
    id: 4, 
    name: "Omeprazole 20mg", 
    brand: "Prilosec", 
    price: 55.00, 
    img: "https://5.imimg.com/data5/SELLER/Default/2021/7/II/VA/II/13659046/omeprazole-20-mg-capsule-500x500.jpg",
    description: "For heartburn and acid reflux",
    allergies: ["Omeprazole"],
    category: "Stomach"
  }
];

let cartCount = 0;
let wishlist = [];
let filteredProducts = [...products];

// DOM Elements
const productList = document.getElementById('productList');
const searchInput = document.querySelector('header input');
const sortSelect = document.querySelector('select');
const brandFilters = document.querySelectorAll('aside input[type="checkbox"]');
const priceMin = document.querySelectorAll('aside input[type="number"]')[0];
const priceMax = document.querySelectorAll('aside input[type="number"]')[1];

// Render Products
function renderProducts() {
  productList.innerHTML = filteredProducts.map(p => `
    <div class="product">
      <img src="${p.img}" onclick="openModal('${p.name}','${p.img}',${p.price})">
      <div class="info">
        <h4>${p.name}</h4>
        <div class="price">$${p.price}</div>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <button onclick="addToCart(${p.id})">Add to Cart</button>
        <button class="wishlist-btn" onclick="toggleWishlist(${p.id})">
          ${wishlist.includes(p.id) ? '💔' : '❤'}
        </button>
      </div>
    </div>
  `).join('');
}

// Cart Function
function addToCart(id) {
  cartCount++;
  document.getElementById('cartCount').textContent = cartCount;
}

// Wishlist Toggle
function toggleWishlist(id) {
  if (wishlist.includes(id)) {
    wishlist = wishlist.filter(w => w !== id);
  } else {
    wishlist.push(id);
  }
  renderProducts();
}

// Quick View Modal
function openModal(name, img, price) {
  document.getElementById('modalTitle').textContent = name;
  document.getElementById('modalImg').src = img;
  document.getElementById('modalPrice').textContent = '$' + price;
  document.getElementById('quickViewModal').style.display = 'flex';
}
function closeModal() {
  document.getElementById('quickViewModal').style.display = 'none';
}

// Dark Mode Toggle
function toggleDarkMode() {
  document.body.classList.toggle('dark');
}

// Search Products
searchInput.addEventListener('input', () => {
  applyFilters();
});

// Sorting
sortSelect.addEventListener('change', () => {
  if (sortSelect.value.includes("Low")) {
    filteredProducts.sort((a, b) => a.price - b.price);
  } else if (sortSelect.value.includes("High")) {
    filteredProducts.sort((a, b) => b.price - a.price);
  } else {
    filteredProducts = [...products];
  }
  applyFilters();
});

// Brand Filter
brandFilters.forEach(chk => {
  chk.addEventListener('change', () => applyFilters());
});

// Price Filter
priceMin.addEventListener('input', () => applyFilters());
priceMax.addEventListener('input', () => applyFilters());

// Apply All Filters
function applyFilters() {
  const searchValue = searchInput.value.toLowerCase();
  const selectedBrands = Array.from(brandFilters)
    .filter(b => b.checked)
    .map(b => b.nextSibling.textContent.trim());

  const minPrice = parseFloat(priceMin.value) || 0;
  const maxPrice = parseFloat(priceMax.value) || Infinity;

  filteredProducts = products.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchValue);
    const matchesBrand = selectedBrands.length === 0 || selectedBrands.includes(p.brand);
    const matchesPrice = p.price >= minPrice && p.price <= maxPrice;
    return matchesSearch && matchesBrand && matchesPrice;
  });

  renderProducts();
}

// Initial Render
renderProducts();