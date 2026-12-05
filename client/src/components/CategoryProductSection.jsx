import React, { useState, useEffect } from "react";
import ProductCard from "./ProductCard";
import { useWishlist } from "../context/WishlistProvider";
import { SectionHeading } from "./NariHeadingDecoration";

const API_BASE_URL =
    import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";

/**
 * Renders a single "shop by category" product row on the home page.
 * Fully dynamic — pass in a category document (from /categories/) and it
 * fetches that category's products, renders them, and hides itself
 * automatically if the category has no products yet.
 */
const CategoryProductSection = ({ category, alternate = false }) => {
    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const { toggleWishlist, isInWishlist } = useWishlist();

    useEffect(() => {
        let activeController = null;
        const loadCategoryProducts = () => {
            if (activeController) activeController.abort();
            activeController = new AbortController();
            const controller = activeController;
            fetch(
                `${API_BASE_URL}/products/?category=${encodeURIComponent(category.name)}&limit=8`,
                { signal: controller.signal }
            )
                .then((r) => r.json())
                .then((data) => {
                    const normalized = (Array.isArray(data) ? data : []).map(
                        (p) => ({
                            id: p._id || p.id,
                            name: p.name,
                            brand: p.brand || "Nari Pehnawa",
                            price: p.price,
                            originalPrice: p.original_price,
                            discount: p.discount,
                            image: p.image,
                            images: p.images || [],
                            onSale: p.on_sale,
                            isNew: p.is_new,
                            category: p.category,
                            sizes: p.sizes || [],
                            colors: p.colors || [],
                            rating: p.rating || 0,
                            review_count: p.review_count || 0,
                            description: p.description || "",
                            deal_type: p.deal_type || null,
                            deal_text: p.deal_text || null,
                            updated_at: p.updated_at || p.created_at || null,
                        }),
                    );
                    setProducts(normalized);
                })
                .catch((e) => {
                    if (e.name !== "AbortError") {
                        console.error(
                            `CategoryProductSection (${category.name}) fetch error:`,
                            e,
                        );
                    }
                })
                .finally(() => {
                    if (!controller.signal.aborted) setLoading(false);
                });
        };

        setLoading(true);
        loadCategoryProducts();
        window.addEventListener("np_cache_invalidated", loadCategoryProducts);
        window.addEventListener("np_deals_updated", loadCategoryProducts);
        return () => {
            window.removeEventListener("np_cache_invalidated", loadCategoryProducts);
            window.removeEventListener("np_deals_updated", loadCategoryProducts);
            if (activeController) activeController.abort();
        };
    }, [category.name]);

    const accent = category.border_color || "#8B0000";
    const bg = alternate ? "#ffffff" : "#fdf8f5";

    if (loading) {
        return (
            <section className="py-8" style={{ background: bg }}>
                <div className="container mx-auto px-4">
                    <div className="text-center mb-8">
                        <SectionHeading style={{ color: accent }}>
                            {category.name.toUpperCase()}
                        </SectionHeading>
                    </div>
                    <div className="flex justify-center py-12">
                        <div
                            className="w-10 h-10 border-4 border-t-transparent rounded-full animate-spin"
                            style={{
                                borderColor: accent,
                                borderTopColor: "transparent",
                            }}
                        />
                    </div>
                </div>
            </section>
        );
    }

    // Hide the whole section if this category has no products yet.
    if (products.length === 0) return null;

    return (
        <section className="py-12" style={{ background: bg }}>
            <div className="container mx-auto px-4">
                {/* Section Header */}
                <div className="text-center mb-8">
                    <SectionHeading style={{ color: accent }}>
                        {category.name.toUpperCase()}
                    </SectionHeading>
                    {category.tagline && (
                        <p className="text-xs md:text-sm text-stone-500 mt-2 font-sans max-w-md mx-auto">
                            {category.tagline}
                        </p>
                    )}
                    <div className="w-16 h-0.5 bg-gradient-to-r from-transparent via-[#8B0000]/60 to-transparent mx-auto mt-2.5" />
                </div>

                {/* Products Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 md:gap-4 mb-12">
                    {products.map((product) => (
                        <ProductCard
                            key={product.id}
                            product={product}
                            onWishlistToggle={toggleWishlist}
                            isWishlisted={isInWishlist(product.id)}
                        />
                    ))}
                </div>

                {/* View More Button */}
                <div className="text-center">
                    <a href={category.link || "/"}>
                        <button
                            style={{ background: accent }}
                            className="text-white px-12 py-3 rounded-xl font-bold text-base hover:shadow-xl transform hover:scale-105 transition-all duration-300"
                        >
                            View More
                        </button>
                    </a>
                </div>
            </div>
        </section>
    );
};

export default CategoryProductSection;
