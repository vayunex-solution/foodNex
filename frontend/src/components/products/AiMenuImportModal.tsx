'use client';

import { useMemo, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, FileJson, Sparkles, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { buildAiDishImageUrl } from '@/lib/dish-image';

const CHATGPT_MENU_PROMPT = `Extract the complete restaurant/cafe menu from the attached PDF or menu images and return ONLY valid JSON (no markdown explanation, no extra text) in this exact format:

{
  "categories": [
    {
      "name": "Category Name (e.g. Starters, Noodles, Beverages)",
      "items": [
        {
          "name": "Item Name",
          "price": 140,
          "description": "Short description if shown on menu, else empty string",
          "is_veg": true,
          "image_url": "https://image.pollinations.ai/prompt/Item+Name+indian+food+dish?width=320&height=320&nologo=true",
          "variants": [
            { "name": "Half", "price": 90 },
            { "name": "Full", "price": 140 }
          ]
        }
      ]
    }
  ]
}

Rules:
- Include EVERY category and EVERY item with accurate numeric prices.
- If an item has only 1 price, set "price" and leave "variants": [].
- If an item has multiple sizes/portions (Half/Full, Small/Medium/Large, Regular/Large), put all sizes in "variants" and set "price" to the lowest/default variant price.
- Set "is_veg": true for veg, false for non-veg, or null if unclear.
- Set "image_url" to a Pollinations AI food photography URL for each dish (replace spaces with +).
- Output valid JSON only.`;

interface ParsedVariant {
  name: string;
  price: number;
}

interface ParsedItem {
  name: string;
  price: number;
  description?: string;
  is_veg?: boolean | null;
  image_url?: string;
  variants: ParsedVariant[];
}

interface ParsedCategory {
  name: string;
  description?: string;
  items: ParsedItem[];
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) return fenceMatch[1].trim();
  return trimmed;
}

function parseMenuJson(raw: string): {
  categories: ParsedCategory[];
  totalItems: number;
  totalVariants: number;
  error: string | null;
} {
  if (!raw.trim()) {
    return { categories: [], totalItems: 0, totalVariants: 0, error: null };
  }
  try {
    const cleaned = stripCodeFences(raw);
    const parsed = JSON.parse(cleaned) as { categories?: unknown };
    const rawCats = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.categories)
        ? parsed.categories
        : null;
    if (!rawCats || rawCats.length === 0) {
      return {
        categories: [],
        totalItems: 0,
        totalVariants: 0,
        error: 'JSON must contain a non-empty "categories" array.',
      };
    }

    const categories: ParsedCategory[] = [];
    let totalItems = 0;
    let totalVariants = 0;

    for (const c of rawCats) {
      if (!c || typeof c !== 'object') continue;
      const catObj = c as Record<string, unknown>;
      const catName = typeof catObj.name === 'string' ? catObj.name.trim() : '';
      if (!catName) continue;

      const rawItems = Array.isArray(catObj.items) ? catObj.items : [];
      const items: ParsedItem[] = [];
      for (const it of rawItems) {
        if (!it || typeof it !== 'object') continue;
        const itObj = it as Record<string, unknown>;
        const itemName = typeof itObj.name === 'string' ? itObj.name.trim() : '';
        if (!itemName) continue;

        const variants: ParsedVariant[] = [];
        if (Array.isArray(itObj.variants)) {
          for (const v of itObj.variants) {
            if (!v || typeof v !== 'object') continue;
            const vObj = v as Record<string, unknown>;
            const vName = typeof vObj.name === 'string' ? vObj.name.trim() : '';
            const vPrice = Number(vObj.price);
            if (vName && Number.isFinite(vPrice) && vPrice >= 0) {
              variants.push({ name: vName, price: vPrice });
            }
          }
        }

        let basePrice = Number(itObj.price);
        if (!Number.isFinite(basePrice) || basePrice < 0) {
          if (variants.length > 0) {
            basePrice = Math.min(...variants.map((v) => v.price));
          } else {
            continue;
          }
        }

        items.push({
          name: itemName,
          price: basePrice,
          description: typeof itObj.description === 'string' ? itObj.description.trim() : undefined,
          is_veg: typeof itObj.is_veg === 'boolean' ? itObj.is_veg : null,
          image_url:
            typeof itObj.image_url === 'string' && itObj.image_url.trim().startsWith('http')
              ? itObj.image_url.trim()
              : buildAiDishImageUrl(itemName),
          variants,
        });
        totalItems++;
        totalVariants += variants.length;
      }

      if (items.length > 0) {
        categories.push({
          name: catName,
          description: typeof catObj.description === 'string' ? catObj.description.trim() : undefined,
          items,
        });
      }
    }

    if (categories.length === 0 || totalItems === 0) {
      return {
        categories: [],
        totalItems: 0,
        totalVariants: 0,
        error: 'No valid categories or items with numeric prices were found.',
      };
    }

    return { categories, totalItems, totalVariants, error: null };
  } catch (err: unknown) {
    return {
      categories: [],
      totalItems: 0,
      totalVariants: 0,
      error: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON format.',
    };
  }
}

interface AiMenuImportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}

export function AiMenuImportModal({ open, onOpenChange, onImported }: AiMenuImportModalProps) {
  const [showSupportImport, setShowSupportImport] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [updateExisting, setUpdateExisting] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [importing, setImporting] = useState(false);
  const [fillingImages, setFillingImages] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const parsed = useMemo(() => parseMenuJson(jsonText), [jsonText]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(CHATGPT_MENU_PROMPT);
      setCopiedPrompt(true);
      toast.success('ChatGPT prompt copied! Upload menu PDF/images in ChatGPT & paste this.');
      window.setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      toast.error('Could not copy prompt');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setJsonText(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleImport = async () => {
    if (parsed.categories.length === 0 || parsed.error) return;
    setImporting(true);
    try {
      const res = await api.post('/products/bulk-import-json', {
        categories: parsed.categories,
        update_existing: updateExisting,
      });
      const data = res.data as {
        categories_created?: number;
        products_created?: number;
        products_updated?: number;
        products_skipped?: number;
        variants_created?: number;
      };
      toast.success(
        `Menu imported! +${data.categories_created ?? 0} categories, +${data.products_created ?? 0} items, +${data.variants_created ?? 0} variants` +
          (data.products_updated ? `, ${data.products_updated} updated` : '') +
          (data.products_skipped ? `, ${data.products_skipped} skipped` : ''),
      );
      setJsonText('');
      onOpenChange(false);
      onImported();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Failed to import menu JSON';
      toast.error(msg);
    } finally {
      setImporting(false);
    }
  };

  const handleAutoFillImages = async () => {
    setFillingImages(true);
    try {
      const res = await api.post('/products/auto-fill-images');
      const count = Number((res.data as { updated?: number })?.updated ?? 0);
      toast.success(
        count > 0
          ? `Added AI dish images to ${count} menu item(s)! They will also sync to QR Menu.`
          : 'All menu items already have images.',
      );
      onImported();
    } catch {
      toast.error('Could not auto-fill dish images');
    } finally {
      setFillingImages(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-brand" />
            1-Click Menu Setup
          </DialogTitle>
          <DialogDescription>
            Send your menu photo or PDF to our onboarding team for free 10-minute setup, or use Support Import below.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-foreground">
                Free Done-For-You Menu Setup (10 Minutes)
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                WhatsApp your menu photo or PDF to our team — we configure categories, variants &amp; GST rates for you.
              </p>
            </div>
            <a
              href="https://wa.me/918307271155?text=Hi%20FoodNex%20Team%2C%20please%20help%20setup%20my%20restaurant%20menu."
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Send Menu on WhatsApp
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <span className="text-xs text-muted-foreground">
              Auto-fill AI image links for existing menu &amp; QR Menu, or open Support Import
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={fillingImages}
                onClick={handleAutoFillImages}
              >
                {fillingImages ? 'Filling Images...' : 'Auto-Fill AI Dish Images'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowSupportImport((v) => !v)}
              >
                {showSupportImport ? 'Hide Support Import' : 'Open Support Import'}
              </Button>
            </div>
          </div>

          {showSupportImport && (
          <>
          {/* Step 1: ChatGPT Prompt */}
          <div className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Step 1: Copy this prompt &amp; upload your Menu PDF / Photos to ChatGPT
                </p>
                <p className="text-xs text-muted-foreground">
                  Works with ChatGPT, Gemini, or Claude. Attach menu images/PDF and send this prompt.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href="https://chatgpt.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                >
                  Open ChatGPT
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <Button type="button" size="sm" variant="outline" onClick={handleCopyPrompt}>
                  {copiedPrompt ? (
                    <>
                      <Check className="h-3.5 w-3.5 me-1 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 me-1" />
                      Copy Prompt
                    </>
                  )}
                </Button>
              </div>
            </div>
            <pre className="max-h-28 overflow-y-auto rounded-lg border border-border bg-background p-2.5 text-[11px] leading-relaxed text-muted-foreground whitespace-pre-wrap">
              {CHATGPT_MENU_PROMPT}
            </pre>
          </div>

          {/* Step 2: Paste JSON */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <FileJson className="h-4 w-4 text-brand" />
                Step 2: Paste AI JSON Output Here
              </label>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json,text/plain"
                  className="hidden"
                  onChange={handleFileChange}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5 me-1" />
                  Load .json File
                </Button>
              </div>
            </div>
            <textarea
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              rows={8}
              placeholder='Paste the JSON from ChatGPT here... e.g. { "categories": [ { "name": "Starters", "items": [...] } ] }'
              className="w-full rounded-xl border border-border bg-background p-3 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>

          {/* Validation / Live Preview */}
          {parsed.error && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {parsed.error}
            </div>
          )}

          {parsed.categories.length > 0 && !parsed.error && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  Ready to Import: {parsed.categories.length} Categories · {parsed.totalItems} Items ·{' '}
                  {parsed.totalVariants} Variants
                </p>
                <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={updateExisting}
                    onChange={(e) => setUpdateExisting(e.target.checked)}
                    className="rounded border-border"
                  />
                  Update prices if item already exists
                </label>
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1.5 text-xs">
                {parsed.categories.slice(0, 6).map((cat, idx) => (
                  <div
                    key={`${cat.name}-${idx}`}
                    className="flex items-center justify-between rounded-lg bg-background/80 px-2.5 py-1.5 border border-border/60"
                  >
                    <span className="font-medium text-foreground">{cat.name}</span>
                    <span className="text-muted-foreground">
                      {cat.items.length} items (e.g. {cat.items[0]?.name} · ₹{cat.items[0]?.price})
                    </span>
                  </div>
                ))}
                {parsed.categories.length > 6 && (
                  <p className="text-[11px] text-muted-foreground px-1">
                    +{parsed.categories.length - 6} more categories...
                  </p>
                )}
              </div>
            </div>
          )}
          </>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {showSupportImport && (
          <Button
            type="button"
            disabled={importing || parsed.categories.length === 0 || Boolean(parsed.error)}
            onClick={handleImport}
          >
            {importing
              ? 'Importing...'
              : `Import ${parsed.totalItems > 0 ? `${parsed.totalItems} Items` : 'Menu'}`}
          </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
