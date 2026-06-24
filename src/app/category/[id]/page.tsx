import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/chat/ProductCard";
import { getCategoryById, getProductsByCategory } from "@/lib/db/products";

export default async function CategoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const category = getCategoryById(id);
  if (!category) notFound();

  const products = getProductsByCategory(id);

  return (
    <div className="mx-auto min-h-dvh max-w-3xl bg-white px-4 py-6">
      <Link href="/" className="mb-4 inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-red-700">
        <ArrowLeft className="h-4 w-4" /> Back to assistant
      </Link>

      <h1 className="text-2xl font-bold text-neutral-900">{category.name}</h1>
      <p className="mb-6 mt-1 text-sm text-neutral-600">{category.description}</p>

      <div className="flex flex-wrap gap-3">
        {products.map((p) => (
          <ProductCard key={p.id} product={p} className="w-40" />
        ))}
      </div>
    </div>
  );
}
