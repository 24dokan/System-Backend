/**
 * The marketplace category tree: main category > sub-category > leaf category. Products are listed in leaf categories.
 * Used by the normal seed (so every install starts with the tree) and by the demo seed, which also fills every leaf with products.
 *
 * Each leaf is: [name, lowest price in RM, highest price in RM, variation kind, product types].
 * `mods` are made-up brand and style words; the demo seed combines them with the product types to name products.
 */
export type Variant = 'none' | 'size' | 'shoe' | 'colour' | 'storage' | 'memory';
export type Leaf = [name: string, lowRM: number, highRM: number, variant: Variant, bases: string[]];
export type Sub = [name: string, leaves: Leaf[]];
export type Main = { name: string; commission: number; mods: string[]; about: string; subs: Sub[] };

/** The one option each kind of variation adds. `step` is the extra price (RM) for each step up the list. */
export const VARIANTS: Record<Exclude<Variant, 'none'>, { option: string; values: string[]; step: number }> = {
  size: { option: 'Size', values: ['S', 'M', 'L', 'XL'], step: 0 },
  shoe: { option: 'Size', values: ['39', '40', '41', '42'], step: 0 },
  colour: { option: 'Colour', values: ['Black', 'Silver', 'Blue'], step: 0 },
  storage: { option: 'Storage', values: ['128GB', '256GB', '512GB'], step: 120 },
  memory: { option: 'Capacity', values: ['64GB', '128GB', '256GB'], step: 25 },
};

export const MAIN_CATEGORIES: Main[] = [
  {
    name: 'Electronics', commission: 5, about: 'Phones, computers, cameras, TV and gaming',
    mods: ['Nova', 'Zenix', 'Aurel', 'Pulse', 'Orbit', 'Vertex', 'Kinetic', 'Lumio'],
    subs: [
      ['Mobiles & Tablets', [
        ['Mobiles', 349, 4299, 'storage', ['5G Smartphone', 'Dual SIM Smartphone', 'Camera Phone', 'Rugged Phone', 'Foldable Phone']],
        ['Tablets', 299, 3599, 'storage', ['10-inch Tablet', 'Kids Tablet', 'Drawing Tablet', 'Pro Tablet', 'Mini Tablet']],
        ['Accessories & Supplies', 12, 199, 'colour', ['Phone Case', 'Screen Protector', 'Fast Charger', 'Power Bank', 'USB-C Cable', 'Phone Stand']],
      ]],
      ['Desktops Computers & Laptops', [
        ['Laptops', 1299, 7999, 'storage', ['Ultrabook', 'Gaming Laptop', 'Student Laptop', 'Business Laptop', '2-in-1 Laptop']],
        ['Desktops Computers', 899, 6499, 'storage', ['Tower PC', 'Mini PC', 'All-in-One PC', 'Gaming Desktop', 'Workstation']],
        ['Computer Accessories', 15, 899, 'colour', ['Wireless Mouse', 'Mechanical Keyboard', 'USB Hub', 'Laptop Stand', 'Webcam', '27-inch Monitor']],
        ['Scanners', 199, 1999, 'none', ['Flatbed Scanner', 'Portable Scanner', 'Document Scanner', 'Photo Scanner', 'Barcode Scanner']],
      ]],
      ['Cameras', [
        ['Drones', 249, 6999, 'none', ['Camera Drone', 'Mini Drone', 'Racing Drone', 'Foldable Drone', 'Pro Aerial Drone']],
        ['Memory Cards', 19, 399, 'memory', ['SD Card', 'MicroSD Card', 'High Speed SD Card', 'Card Reader Kit', 'Endurance MicroSD']],
        ['Monopod & Tripod', 25, 599, 'colour', ['Travel Tripod', 'Carbon Monopod', 'Phone Tripod', 'Tabletop Tripod', 'Video Fluid Tripod']],
        ['Sports & Action Cameras', 199, 1799, 'none', ['4K Action Camera', 'Waterproof Action Camera', 'Helmet Camera', '360 Camera', 'Dash Camera']],
        ['Best Point and Shoot Camera', 399, 3999, 'none', ['Compact Camera', 'Zoom Camera', 'Vlogging Camera', 'Mirrorless Camera', 'Instant Camera']],
      ]],
      ['TV , A/V , Gaming & Wearables', [
        ['Television', 599, 7999, 'none', ['43-inch Smart TV', '55-inch 4K TV', '65-inch OLED TV', '32-inch HD TV', 'QLED TV']],
        ['Wearable Technology', 79, 1999, 'colour', ['Smart Watch', 'Fitness Band', 'Sleep Tracker Ring', 'Kids Smart Watch', 'GPS Sports Watch']],
        ['Video', 69, 1499, 'none', ['HD Projector', 'Streaming Box', 'HDMI Cable Set', 'Video Capture Card', 'Mini Projector']],
        ['Audio', 29, 1799, 'colour', ['Wireless Earbuds', 'Over-ear Headphones', 'Bluetooth Speaker', 'Soundbar', 'Studio Microphone']],
        ['TV, Games & Wearable Accessories', 9, 249, 'colour', ['Remote Control', 'TV Wall Mount', 'Watch Strap', 'Charging Dock', 'Controller Grip']],
      ]],
      ['Gaming', [
        ['Video Games', 49, 329, 'none', ['Adventure Game', 'Racing Game', 'Football Game', 'Party Game', 'Role-Playing Game', 'Puzzle Game']],
        ['Gaming Accessories', 29, 899, 'colour', ['Gaming Headset', 'Gaming Mouse', 'Controller', 'Gaming Chair Cushion', 'Mouse Pad XL', 'Charging Stand']],
      ]],
    ],
  },
  {
    name: "Women's Fashion", commission: 12, about: 'Clothing, shoes, bags, jewellery and watches for women and girls',
    mods: ['Bunga', 'Aurora', 'Melati', 'Sutera', 'Laila', 'Cinta', 'Dahlia', 'Zahra'],
    subs: [
      ['Clothing', [
        ['Dresses', 49, 289, 'size', ['Wrap Dress', 'Maxi Dress', 'Midi Dress', 'Shirt Dress', 'Slip Dress']],
        ['Tops', 25, 129, 'size', ['Knit Top', 'Crop Top', 'Peplum Top', 'Tank Top', 'Puff Sleeve Top']],
        ['T-Shirt', 19, 89, 'size', ['Graphic Tee', 'Basic Tee', 'Oversized Tee', 'Striped Tee', 'Fitted Tee']],
        ['Jackets & Coats', 69, 399, 'size', ['Denim Jacket', 'Bomber Jacket', 'Trench Coat', 'Blazer', 'Cardigan Coat']],
        ['Blouses & Shirts', 35, 159, 'size', ['Chiffon Blouse', 'Linen Shirt', 'Ruffle Blouse', 'Satin Shirt', 'Batik Blouse']],
      ]],
      ['Eyewear', [
        ['Sunglasses', 29, 349, 'colour', ['Cat-eye Sunglasses', 'Round Sunglasses', 'Oversized Sunglasses', 'Polarised Sunglasses', 'Aviator Sunglasses']],
        ['Eyeglasses', 39, 399, 'colour', ['Blue Light Glasses', 'Round Frame Glasses', 'Cat-eye Frame', 'Lightweight Frame', 'Reading Glasses']],
      ]],
      ['Bags', [
        ['Tote Bags', 39, 299, 'colour', ['Canvas Tote', 'Leather Tote', 'Shopper Tote', 'Zip Tote', 'Weekend Tote']],
        ['Top Handle Bags', 59, 399, 'colour', ['Structured Handbag', 'Mini Top Handle', 'Satchel', 'Bucket Handbag', 'Boston Bag']],
        ['Cross Body & Shoulder Bags', 35, 259, 'colour', ['Sling Bag', 'Shoulder Bag', 'Saddle Bag', 'Chain Crossbody', 'Phone Crossbody']],
        ['Backpacks', 45, 249, 'colour', ['Mini Backpack', 'Travel Backpack', 'Leather Backpack', 'Nylon Backpack', 'Campus Backpack']],
        ['Clutch Bag', 25, 199, 'colour', ['Evening Clutch', 'Wristlet Clutch', 'Envelope Clutch', 'Beaded Clutch', 'Card Clutch']],
      ]],
      ['Shoes', [
        ['Sneakers', 59, 349, 'shoe', ['White Sneakers', 'Platform Sneakers', 'Running Sneakers', 'Slip-on Sneakers', 'Retro Sneakers']],
        ['Flat Shoes', 29, 179, 'shoe', ['Ballet Flats', 'Loafer Flats', 'Pointed Flats', 'Mary Jane Flats', 'Bow Flats']],
        ['High Heels', 49, 279, 'shoe', ['Block Heels', 'Stiletto Heels', 'Kitten Heels', 'Ankle Strap Heels', 'Wedge Heels']],
        ['Boots', 79, 399, 'shoe', ['Ankle Boots', 'Chelsea Boots', 'Knee-high Boots', 'Combat Boots', 'Rain Boots']],
        ['Sandals', 25, 169, 'shoe', ['Flat Sandals', 'Platform Sandals', 'Strappy Sandals', 'Slides', 'Sport Sandals']],
      ]],
      ['Jewellery', [
        ['Bracelets & Bangles', 19, 499, 'none', ['Charm Bracelet', 'Gold Bangle', 'Pearl Bracelet', 'Tennis Bracelet', 'Cuff Bangle']],
        ['Rings', 15, 599, 'none', ['Stackable Ring', 'Signet Ring', 'Pearl Ring', 'Crystal Ring', 'Adjustable Ring']],
        ['Earrings', 12, 399, 'none', ['Stud Earrings', 'Hoop Earrings', 'Drop Earrings', 'Pearl Earrings', 'Ear Cuffs']],
        ['Jewellery Sets', 39, 699, 'none', ['Bridal Set', 'Pearl Set', 'Crystal Set', 'Everyday Set', 'Gold-plated Set']],
        ['Gold Bar', 450, 12000, 'none', ['1g Gold Bar', '5g Gold Bar', '10g Gold Bar', '50g Gold Bar', 'Gold Coin']],
      ]],
      ['Watches', [
        ['Fashion', 49, 399, 'colour', ['Minimalist Watch', 'Bracelet Watch', 'Mesh Strap Watch', 'Crystal Watch', 'Leather Strap Watch']],
        ['Watches Business', 89, 699, 'colour', ['Slim Dress Watch', 'Steel Business Watch', 'Chronograph Watch', 'Two-tone Watch', 'Automatic Watch']],
        ['Casual', 39, 299, 'colour', ['Canvas Strap Watch', 'Silicone Watch', 'Retro Digital Watch', 'Colourful Watch', 'Everyday Watch']],
        ['Sports Watch', 59, 499, 'colour', ['Waterproof Sports Watch', 'Running Watch', 'Dive Watch', 'Digital Sports Watch', 'Rugged Watch']],
      ]],
      ['Girls Fashion', [
        ['Clothing', 15, 99, 'size', ['School Dress', 'Party Dress', 'Cotton Pyjamas', 'Denim Skirt', 'Hoodie']],
        ['Shoes', 25, 129, 'shoe', ['School Shoes', 'Glitter Sneakers', 'Jelly Sandals', 'Ballet Flats', 'Light-up Shoes']],
        ['Watches', 19, 99, 'colour', ['Kids Analog Watch', 'Kids Digital Watch', 'Cartoon Watch', 'Waterproof Kids Watch', 'Glitter Watch']],
        ['Accessories', 5, 59, 'colour', ['Hair Clips Set', 'Scrunchie Pack', 'Headband', 'Mini Purse', 'Hijab Pin Set']],
      ]],
    ],
  },
  {
    name: "Men's Fashion", commission: 12, about: 'Clothing, shoes, bags, jewellery and watches for men and boys',
    mods: ['Jantan', 'Kaki', 'Tuan', 'Kelana', 'Sartor', 'Harimau', 'Ironwood', 'Pelita'],
    subs: [
      ['Men Clothing', [
        ['Jackets and Coats', 79, 449, 'size', ['Bomber Jacket', 'Windbreaker', 'Denim Jacket', 'Padded Coat', 'Harrington Jacket']],
        ['T-Shirts', 19, 99, 'size', ['Crew Neck Tee', 'Polo Shirt', 'Pocket Tee', 'Long Sleeve Tee', 'Graphic Tee']],
        ['Pants', 39, 199, 'size', ['Slim Chinos', 'Cargo Pants', 'Jogger Pants', 'Formal Trousers', 'Linen Pants']],
        ['Jeans', 49, 249, 'size', ['Slim Fit Jeans', 'Straight Jeans', 'Relaxed Jeans', 'Black Jeans', 'Ripped Jeans']],
        ['Shirts', 35, 189, 'size', ['Oxford Shirt', 'Linen Shirt', 'Batik Shirt', 'Flannel Shirt', 'Mandarin Collar Shirt']],
      ]],
      ['Bags', [
        ['Messenger Bag', 49, 329, 'colour', ['Canvas Messenger', 'Leather Messenger', 'Waterproof Messenger', 'Laptop Messenger', 'Mini Messenger']],
        ['Business Bags', 79, 499, 'colour', ['Briefcase', 'Laptop Briefcase', 'Document Bag', 'Slim Business Bag', 'Roller Business Bag']],
        ['Crossbody Bags', 35, 249, 'colour', ['Chest Bag', 'Sling Bag', 'Utility Crossbody', 'Nylon Crossbody', 'Leather Crossbody']],
        ['Card Holder', 15, 129, 'colour', ['Slim Card Holder', 'Leather Card Case', 'Coin Card Holder', 'Passport Holder', 'Money Clip Wallet']],
        ['Backpacks', 45, 289, 'colour', ['Laptop Backpack', 'Travel Backpack', 'Hiking Backpack', 'Roll-top Backpack', 'Anti-theft Backpack']],
      ]],
      ['Eyewear', [
        ['Sunglasses', 29, 349, 'colour', ['Aviator Sunglasses', 'Wayfarer Sunglasses', 'Sport Sunglasses', 'Polarised Sunglasses', 'Square Sunglasses']],
        ['Eyeglasses', 39, 399, 'colour', ['Blue Light Glasses', 'Titanium Frame', 'Rectangular Frame', 'Round Frame', 'Reading Glasses']],
      ]],
      ['Shoes', [
        ['Sneakers', 69, 399, 'shoe', ['Low-top Sneakers', 'Running Sneakers', 'Leather Sneakers', 'Canvas Sneakers', 'Chunky Sneakers']],
        ['Loafers', 59, 349, 'shoe', ['Leather Loafers', 'Suede Loafers', 'Penny Loafers', 'Driving Loafers', 'Tassel Loafers']],
        ['Formal Shoes', 79, 449, 'shoe', ['Oxford Shoes', 'Derby Shoes', 'Monk Strap Shoes', 'Brogues', 'Patent Dress Shoes']],
        ['Mules and Clogs', 29, 179, 'shoe', ['Leather Mules', 'Rubber Clogs', 'Suede Mules', 'Garden Clogs', 'Cushioned Clogs']],
        ['Boots', 89, 459, 'shoe', ['Chelsea Boots', 'Work Boots', 'Desert Boots', 'Hiking Boots', 'Combat Boots']],
      ]],
      ['Jewellery', [
        ['Pendants and Necklaces', 19, 399, 'none', ['Steel Pendant', 'Dog Tag Necklace', 'Chain Necklace', 'Cross Pendant', 'Leather Cord Necklace']],
        ['Bracelets', 15, 299, 'none', ['Leather Bracelet', 'Steel Bracelet', 'Beaded Bracelet', 'Cuff Bracelet', 'Rope Bracelet']],
        ['Rings', 15, 349, 'none', ['Steel Ring', 'Signet Ring', 'Band Ring', 'Titanium Ring', 'Black Ring']],
      ]],
      ['Watches for Men', [
        ['Business Watch', 99, 799, 'colour', ['Dress Watch', 'Chronograph Watch', 'Automatic Watch', 'Slim Steel Watch', 'Moon Phase Watch']],
        ['Casual Watches', 39, 299, 'colour', ['Canvas Strap Watch', 'Field Watch', 'Everyday Watch', 'Retro Watch', 'Leather Casual Watch']],
        ['Fashion Watches', 49, 399, 'colour', ['Skeleton Watch', 'Minimalist Watch', 'Mesh Watch', 'Black Steel Watch', 'Gold Tone Watch']],
        ['Sport Watches', 59, 499, 'colour', ['Dive Watch', 'Digital Sport Watch', 'Running Watch', 'Rugged Watch', 'Solar Watch']],
      ]],
      ["Boys' Clothing", [
        ['Clothing', 15, 99, 'size', ['School Uniform Shirt', 'Cargo Shorts', 'Graphic Tee', 'Cotton Pyjamas', 'Hoodie']],
        ['Shoes', 25, 139, 'shoe', ['School Shoes', 'Light-up Sneakers', 'Football Boots', 'Velcro Sneakers', 'Sandals']],
        ['Watches', 19, 99, 'colour', ['Kids Digital Watch', 'Cartoon Watch', 'Waterproof Kids Watch', 'Sports Kids Watch', 'Kids Smart Watch']],
        ['Accessories', 5, 59, 'colour', ['Cap', 'Belt', 'Suspenders', 'Bow Tie', 'Wallet']],
      ]],
    ],
  },
  {
    name: 'Beauty & Health', commission: 10, about: 'Skin care, makeup, supplements and everyday health',
    mods: ['Glowmore', 'Pure Leaf', 'Sari Bumi', 'Vitalis', 'Aqua Bloom', 'Herbaria', 'Kasih', 'Nurture'],
    subs: [
      ['Beauty', [
        ['Skin Care', 15, 299, 'none', ['Hydrating Face Cream', 'Vitamin C Serum', 'Gentle Foam Cleanser', 'Daily Sunscreen SPF50', 'Night Repair Mask', 'Rice Water Toner']],
        ['Personal Care', 9, 129, 'none', ['Argan Hair Oil', 'Body Wash', 'Deodorant Roll-on', 'Shampoo', 'Hand Cream', 'Toothpaste Set']],
        ['Makeup', 12, 189, 'colour', ['Matte Lipstick', 'Cushion Foundation', 'Eyeshadow Palette', 'Mascara', 'Blusher', 'Brow Pencil']],
        ['Perfume', 29, 499, 'none', ['Eau de Parfum', 'Body Mist', 'Oud Perfume Oil', 'Pocket Perfume Set', 'Floral Eau de Toilette']],
        ['Beauty Tools', 9, 249, 'none', ['Makeup Brush Set', 'Facial Roller', 'Hair Dryer', 'Eyelash Curler', 'Sponge Set', 'LED Mirror']],
      ]],
      ['Health', [
        ['Food Supplements', 19, 249, 'none', ['Multivitamin Tablets', 'Fish Oil Capsules', 'Collagen Drink', 'Probiotic Sachets', 'Vitamin D3', 'Calcium Chewables']],
        ['Health Food Supplements', 25, 259, 'none', ['Bird Nest Drink', 'Honey Sachets', 'Ginseng Extract', 'Spirulina Tablets', 'Protein Powder', 'Herbal Tonic']],
        ['Medical Supplies', 9, 299, 'none', ['Digital Thermometer', 'Blood Pressure Monitor', 'First Aid Kit', 'Face Mask Box', 'Pulse Oximeter', 'Hand Sanitiser']],
        ['Vision Care', 12, 189, 'none', ['Contact Lens Solution', 'Daily Contact Lenses', 'Eye Drops', 'Lens Case Set', 'Eye Mask', 'Screen Eye Spray']],
      ]],
    ],
  },
  {
    name: 'Baby & Toys', commission: 8, about: 'Baby gear, nursery, maternity, toys and games',
    mods: ['Little Orbit', 'Tiny Tots', 'Cheeky', 'Bambino', 'Sprout', 'Pixie', 'Wobble', 'Cuddle'],
    subs: [
      ['Baby & Toddler', [
        ['Baby Gear', 49, 1499, 'colour', ['Baby Stroller', 'Car Seat', 'Baby Carrier', 'Bouncer', 'Walker', 'High Chair']],
        ['Nursery', 29, 899, 'colour', ['Baby Cot', 'Crib Mattress', 'Night Light', 'Baby Monitor', 'Nursery Storage Bin', 'Blackout Curtain']],
        ['Health & Safety', 9, 199, 'none', ['Baby Wash', 'Nappy Rash Cream', 'Safety Gate', 'Socket Covers', 'Digital Ear Thermometer', 'Nail Care Set']],
        ['Clothing & Accessories', 9, 129, 'size', ['Bamboo Muslin Swaddle', 'Baby Bib Set', 'Onesie Pack', 'Sleepsuit', 'Hat and Mittens', 'Baby Socks Pack']],
        ['Maternity Care', 19, 349, 'none', ['Nursing Pillow', 'Breast Pump', 'Maternity Belt', 'Nursing Bra', 'Stretch Mark Cream', 'Postnatal Wrap']],
      ]],
      ['Toys & Games', [
        ['Sports & Outdoor Play', 15, 349, 'colour', ['Kids Bicycle', 'Bubble Machine', 'Mini Football Set', 'Sand Play Set', 'Water Gun', 'Kite']],
        ['Learning & Education', 15, 199, 'none', ['Alphabet Blocks', 'Magnetic Tiles', 'Science Kit', 'Wooden Abacus', 'Flash Cards', 'Coding Robot']],
        ['Action Figures & Collectibles', 9, 249, 'none', ['Robot Figure', 'Dinosaur Set', 'Superhero Figure', 'Die-cast Car Set', 'Collector Figurine', 'Animal Figure Set']],
        ['Play Pretend', 15, 229, 'none', ['Kitchen Play Set', 'Doctor Kit', 'Tool Set', 'Tea Party Set', 'Dress-up Costume', 'Shopping Cart Toy']],
        ['Puzzle', 9, 129, 'none', ['Jigsaw 100 Pieces', 'Wooden Puzzle', 'Floor Puzzle', 'Brain Teaser Cube', '3D Puzzle', 'Number Puzzle']],
      ]],
    ],
  },
  {
    name: 'Sports & Outdoors', commission: 9, about: 'Fishing, fitness, sports and outdoor recreation',
    mods: ['TrailBound', 'Reelmaster', 'Summit', 'Alpha', 'Ridgeline', 'Hornet', 'Aquila', 'Rimba'],
    subs: [
      ['Fishing', [['Fishing Accessories', 9, 399, 'none', ['Fishing Line Spool', 'Tackle Box', 'Lure Set', 'Hook Assortment', 'Fishing Pliers', 'Landing Net']]]],
      ['Exercise & Fitness', [['Backpack and Bags', 29, 249, 'colour', ['Gym Duffel Bag', 'Running Backpack', 'Yoga Mat Bag', 'Drawstring Gym Bag', 'Waist Pack', 'Shoe Bag']]]],
      ['Physical Sports', [['Equipment', 19, 599, 'none', ['Badminton Racket', 'Football', 'Basketball', 'Resistance Band Set', 'Skipping Rope', 'Yoga Mat']]]],
      ['Outdoor Recreation', [['Accessories & Equipment', 19, 799, 'none', ['Camping Tent', 'Sleeping Bag', 'Headlamp', 'Trekking Poles', 'Water Bottle', 'Hammock']]]],
    ],
  },
];

/** Extra mains used only by the demo seed, because the demo sellers already sell food and home items. */
export const DEMO_EXTRA_MAINS: Main[] = [
  {
    name: 'Food & Drink', commission: 6, about: 'Coffee, tea, snacks and pantry',
    mods: ['Kampung', 'Pantry Pals', 'Kopi Corner', 'Warung', 'Golden Grain', 'Sunrise', 'Rasa', 'Tropika'],
    subs: [['Food & Drink', [
      ['Beverages', 9, 129, 'none', ['Kopi O Beans', 'Teh Tarik 3-in-1', 'Cold Brew Pack', 'Barley Drink', 'Green Tea Box', 'Chocolate Malt Drink']],
      ['Snacks', 5, 79, 'none', ['Kaya Butter Biscuits', 'Cassava Chips', 'Salted Egg Crackers', 'Dried Mango', 'Peanut Brittle', 'Seaweed Snack']],
    ]]],
  },
  {
    name: 'Home & Living', commission: 9, about: 'Kitchen, decor and everyday home items',
    mods: ['Rumah', 'Casa', 'Hearth', 'Teduh', 'Anyam', 'Nordik', 'Selesa', 'Kain'],
    subs: [['Home & Living', [
      ['Kitchen', 9, 249, 'none', ['Ceramic Mug Set', 'Bamboo Cutting Board', 'Non-stick Pan', 'Food Container Set', 'Rice Cooker', 'Knife Block']],
      ['Decor', 9, 299, 'colour', ['Linen Cushion Cover', 'Scented Soy Candle', 'Wall Art Print', 'Rattan Basket', 'Table Lamp', 'Photo Frame Set']],
    ]]],
  },
];

/**
 * Creates the categories in `mains` if they are missing, and returns every category id keyed by path,
 * for example "Electronics", "Electronics/Cameras" and "Electronics/Cameras/Drones". Safe to run again.
 */
export async function ensureTree(db: any, mains: Main[]): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  const make = async (name: string, parentId: string | null, rate: number) =>
    (await db.category.findFirst({ where: { name, parentId } })) ?? (await db.category.create({ data: { name, parentId, commissionPercent: rate } }));
  for (const main of mains) {
    const m = await make(main.name, null, main.commission);
    ids[main.name] = m.id;
    for (const [subName, leaves] of main.subs) {
      const s = await make(subName, m.id, main.commission);
      ids[`${main.name}/${subName}`] = s.id;
      for (const [leafName] of leaves) {
        const l = await make(leafName, s.id, main.commission);
        ids[`${main.name}/${subName}/${leafName}`] = l.id;
      }
    }
  }
  return ids;
}
