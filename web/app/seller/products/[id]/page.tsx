'use client';
import { useParams } from 'next/navigation';
import { ProductEditor } from '@/components/ProductEditor';

export default function SellerProductPage() {
  const { id } = useParams<{ id: string }>();
  return <ProductEditor id={id} />;
}
