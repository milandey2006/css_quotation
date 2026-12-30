"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import QuotationForm from "../../components/QuotationForm";
import QuotationPreview from "../../components/QuotationPreview";
import { buildShareSlug } from '../../utils/shareSlug';
import { DEFAULT_QUOTATION_TERMS } from '../../lib/defaultTerms';
import { CLIENT_CATEGORIES } from '../../lib/clientData';
import { handOverQuotation } from '../../lib/quotationToProforma';

// Items need a stable id (independent of array position) so React and dnd-kit can tell items
// apart correctly during drag-reorder -- keying by array index made the rich text editor and
// other fields show stale content after a drag, since React reused component instances for the
// same index instead of moving them with their data.
const withItemIds = (items) =>
  (items || []).map((item) => (item.id ? item : { ...item, id: crypto.randomUUID() }));

function CreateQuotationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const cloneId = searchParams.get('cloneId');

  // Fetch existing or clone
  const id = searchParams.get('id');
  const [isSaving, setIsSaving] = useState(false);
  const [loading, setLoading] = useState(false);

  const [data, setData] = useState({
    quotationNo: `CSS/${new Date().toLocaleString('en-US', { month: 'short' }).toUpperCase()}/${new Date().getFullYear()}/`,
    type: "Quotation", 
    fixedType: true, // Hides toggle
    date: new Date().toISOString().split('T')[0],
    validTill: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    subject: "Quotation For Matrix 5MP IP/ Network camera",
    gstNo: "27AHXPD7350C1Z8", 
    showImages: true,
    showHSN: true,
    sender: {
      name: "Champion Security System",
      address: "Office-21 A Gr Floor, New Apollo Estate Old Nagardas Road, Andheri East Mumbai 400069",
      phone: "8080808109/8080806288",
      email: "info@championsecuritysystem.com", 
      pan: "",
      signatory: "Authorized Signatory"
    },
    receiver: {
      name: "",
      company: "",
      address: "",
      phone: ""
    },
    // Editable "Our Clients" lists; seeded from the shared company defaults but
    // adjustable per quotation in the form. Deep-cloned so edits here never
    // mutate the shared default array.
    clientCategories: CLIENT_CATEGORIES.map(c => ({ ...c, entries: [...c.entries] })),
    items: withItemIds([
      {
        description: "",
        image: "",
        make: "",
        qty: 1,
        price: 0,
        gst: 18
      }
    ]),
    terms: DEFAULT_QUOTATION_TERMS
  });

  useEffect(() => {
    const targetId = id || cloneId;
    if (targetId) {
        setLoading(true);
        fetch(`/api/quotations/${targetId}`)
            .then(res => {
                if (!res.ok) throw new Error("Failed to fetch");
                return res.json();
            })
            .then(quotation => {
                if (quotation.data) {
                    const loadedData = {
                        ...quotation.data,
                        type: 'Quotation',
                        fixedType: true,
                        publicId: quotation.publicId, // Capture Public ID
                        items: withItemIds(quotation.data.items),
                        // Backfill client lists for quotations saved before this field existed.
                        clientCategories: (Array.isArray(quotation.data.clientCategories) && quotation.data.clientCategories.length > 0)
                            ? quotation.data.clientCategories
                            : CLIENT_CATEGORIES.map(c => ({ ...c, entries: [...c.entries] }))
                    };
                    
                    if (cloneId) {
                        // If cloning, reset specific fields to make it a "new" entry
                        // We still want to generate a NEW number for the clone, not use the old one
                        fetch('/api/quotations?limit=1')
                            .then(res => res.json())
                            .then(latest => {
                                let nextNum = 261;
                                if (latest && latest.length > 0) {
                                    const lastNo = latest[0].quotationNo;
                                    const parts = lastNo.split('/');
                                    const lastNumStr = parts[parts.length - 1];
                                    const parsedDetails = parseInt(lastNumStr);
                                    if (!isNaN(parsedDetails)) {
                                        nextNum = parsedDetails + 1;
                                    }
                                }
                                loadedData.quotationNo = `CSS/${new Date().toLocaleString('en-US', { month: 'short' }).toUpperCase()}/${new Date().getFullYear()}/${nextNum}`;
                                loadedData.date = new Date().toISOString().split('T')[0];
                                loadedData.validTill = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
                                delete loadedData.publicId; // Clone shouldn't have old publicId
                                setData(loadedData);
                            })
                            .catch(err => {
                                console.error("Error fetching latest for clone:", err)
                                // Fallback
                                loadedData.quotationNo = `CSS/${new Date().toLocaleString('en-US', { month: 'short' }).toUpperCase()}/${new Date().getFullYear()}/261`;
                                loadedData.date = new Date().toISOString().split('T')[0];
                                loadedData.validTill = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
                                delete loadedData.publicId;
                                setData(loadedData);
                            });
                    } else {
                         setData(loadedData);
                    }
                }
            })
            .catch(err => console.error(err))
            .finally(() => setLoading(false));
    } else {
        // New Quotation - Fetch latest ID
        setLoading(true);
        fetch('/api/quotations?limit=1')
            .then(res => res.json())
            .then(latest => {
                let nextNum = 261;
                if (latest && latest.length > 0) {
                    const lastNo = latest[0].quotationNo;
                    // Expected format: CSS/FEB/2026/261
                    const parts = lastNo.split('/');
                    const lastNumStr = parts[parts.length - 1];
                    const parsedDetails = parseInt(lastNumStr);
                    if (!isNaN(parsedDetails)) {
                        nextNum = parsedDetails + 1;
                    }
                }
                
                const newNo = `CSS/${new Date().toLocaleString('en-US', { month: 'short' }).toUpperCase()}/${new Date().getFullYear()}/${nextNum}`;
                setData(prev => ({ ...prev, quotationNo: newNo }));
            })
            .catch(err => {
                console.error("Error generating new number:", err);
                // Fallback handled by initial state, but let's update strict
                 const newNo = `CSS/${new Date().toLocaleString('en-US', { month: 'short' }).toUpperCase()}/${new Date().getFullYear()}/261`;
                 setData(prev => ({ ...prev, quotationNo: newNo }));
            })
            .finally(() => setLoading(false));
    }
  }, [id, cloneId]);

  // Update document title for PDF filename
  useEffect(() => {
    if (data.subject || data.receiver.name || data.receiver.company) {
        const client = data.receiver.name || data.receiver.company || 'Client';
        const subject = data.subject || 'Quotation';
        document.title = `${subject} - ${client}`;
    } else {
        document.title = 'Champion Security System Quotation';
    }
  }, [data.subject, data.receiver.name, data.receiver.company]);


  const handleDeepChange = (section, field, value) => {
    if (section === 'meta') {
      setData(prev => ({ ...prev, [field]: value }));
    } else {
      setData(prev => ({
        ...prev,
        [section]: {
          ...prev[section],
          [field]: value
        }
      }));
    }
  };

  const handleItemChange = (index, field, value) => {
    const newItems = [...data.items];
    newItems[index] = { ...newItems[index], [field]: value };
    setData(prev => ({ ...prev, items: newItems }));
  };

  const addItem = () => {
    setData(prev => ({
      ...prev,
      items: [...prev.items, { id: crypto.randomUUID(), description: "", make: "", qty: 1, price: 0, gst: 18, image: "", hsn: "" }]
    }));
  };

  const removeItem = (index) => {
    setData(prev => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index)
    }));
  };

  const handleReorderItems = (newItems) => {
    setData(prev => ({ ...prev, items: newItems }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const totalAmount = data.items.reduce((sum, item) => {
        const itemTotal = item.qty * item.price;
        const tax = itemTotal * (item.gst / 100);
        return sum + itemTotal + tax;
      }, 0);

      const payload = {
          quotationNo: data.quotationNo,
          clientName: data.receiver.name || data.receiver.company,
          totalAmount: Math.round(totalAmount),
          date: data.date,
          data: data,
          status: 'Active' 
      };
      console.log('Saving payload:', payload);

      let response;
      const baseUrl = `/api/quotations`;

      if (id) {
          response = await fetch(`${baseUrl}/${id}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
          });
      } else {
          response = await fetch(baseUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
          });
      }

      if (response.ok) {
        router.push('/quotation'); // Redirect to quotation list
      } else {
        alert('Failed to save quotation');
      }
    } catch (error) {
      console.error('Error saving:', error);
      alert('Error saving quotation');
    } finally {
      setIsSaving(false);
    }
  };

  const handleShare = async () => {
      if (!data.publicId) {
          alert('Please save the quotation first to generate a shareable link.');
          return;
      }
      const client = data.receiver?.name || data.receiver?.company || 'client';
      const slug = buildShareSlug(client, data.quotationNo, data.publicId);
      const shareUrl = `${window.location.origin}/quotation/${slug}`;
      try {
          await navigator.clipboard.writeText(shareUrl);
          toast.success('Share link copied! Anyone with this link can view it — no login needed.');
      } catch (err) {
          console.error('Failed to copy: ', err);
          alert('Failed to copy link. Copy manually:\n' + shareUrl);
      }
  };

  const [sidebarWidth, setSidebarWidth] = useState(400);
  const [isResizing, setIsResizing] = useState(false);
  const [mobileView, setMobileView] = useState('edit'); // 'edit' | 'preview' -- mobile-only tab toggle

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (window.innerWidth >= 1280) {
        setSidebarWidth(600);
      } else if (window.innerWidth >= 1024) {
        setSidebarWidth(450);
      } else if (window.innerWidth >= 768) {
        setSidebarWidth(350);
      }
    }
  }, []);

  const startResizing = React.useCallback((mouseDownEvent) => {
    setIsResizing(true);
  }, []);

  const stopResizing = React.useCallback(() => {
    setIsResizing(false);
  }, []);

  const resize = React.useCallback(
    (e) => {
      if (isResizing) {
        const clientX = e.type === 'touchmove' ? e.touches[0].clientX : e.clientX;
        if (clientX > 250 && clientX < window.innerWidth - 300) {
            setSidebarWidth(clientX);
        }
      }
    },
    [isResizing]
  );

  useEffect(() => {
    window.addEventListener("mousemove", resize);
    window.addEventListener("mouseup", stopResizing);
    window.addEventListener("touchmove", resize, { passive: false });
    window.addEventListener("touchend", stopResizing);
    return () => {
      window.removeEventListener("mousemove", resize);
      window.removeEventListener("mouseup", stopResizing);
      window.removeEventListener("touchmove", resize);
      window.removeEventListener("touchend", stopResizing);
    };
  }, [resize, stopResizing]);


  if (loading) {
      return <div className="min-h-screen flex items-center justify-center">Loading Quotation...</div>;
  }

  return (
    <main className="min-h-screen bg-gray-50 flex flex-col md:flex-row md:h-screen md:overflow-hidden select-none print:min-h-0 print:h-auto print:overflow-visible print:block print:bg-white">
      <div className="fixed top-4 left-4 z-50 flex gap-2 print:hidden">
          <button
            onClick={() => router.push('/quotation')}
            className="p-2 bg-white text-slate-600 rounded-lg shadow-md border border-slate-200 hover:text-blue-600 hover:border-blue-400 transition-all flex items-center gap-2"
            title="Back to List"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
            <span className="hidden md:inline font-medium text-sm">Back to List</span>
          </button>
          {id && (
            <button
              onClick={() => {
                handOverQuotation(id, data);
                router.push(`/proforma/create?fromQuotation=${id}`);
              }}
              className="p-2 bg-white text-slate-600 rounded-lg shadow-md border border-slate-200 hover:text-emerald-600 hover:border-emerald-400 transition-all flex items-center gap-2"
              title="Make a Proforma Invoice from this quotation"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6M7 3h7l5 5v13H7a2 2 0 01-2-2V5a2 2 0 012-2z" /></svg>
              <span className="hidden md:inline font-medium text-sm">Convert to PI</span>
            </button>
          )}
      </div>

      {/* Mobile-only Edit/Preview toggle -- desktop always shows both panes side by side */}
      <div className="md:hidden fixed top-4 right-4 z-50 flex bg-white rounded-lg shadow-md border border-slate-200 p-1 gap-1 print:hidden">
          <button
            onClick={() => setMobileView('edit')}
            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${mobileView === 'edit' ? 'bg-blue-600 text-white' : 'text-slate-500'}`}
          >
            Edit
          </button>
          <button
            onClick={() => setMobileView('preview')}
            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${mobileView === 'preview' ? 'bg-blue-600 text-white' : 'text-slate-500'}`}
          >
            Preview
          </button>
      </div>

      <div
        className={`w-full md:h-full overflow-y-auto flex-shrink-0 relative bg-white border-r border-gray-200 z-10 print:hidden pt-16 md:pt-0 ${mobileView === 'edit' ? 'block' : 'hidden'} md:block`}
        style={{ width: typeof window !== 'undefined' && window.innerWidth >= 768 ? sidebarWidth : '100%' }}
      >
        <QuotationForm
          data={data}
          onChange={handleDeepChange}
          onAddItem={addItem}
          onRemoveItem={removeItem}
          onReorderItems={handleReorderItems}
          onItemChange={handleItemChange}
          onSave={handleSave}
          isSaving={isSaving}
          isEditMode={!!id}
          onShare={handleShare}
        />
      </div>

       <div
        className="hidden md:flex w-4 h-full cursor-col-resize hover:bg-blue-500/10 bg-gray-50 transition-colors z-50 items-center justify-center group flex-shrink-0 -ml-2 touch-none"
        onMouseDown={startResizing}
        onTouchStart={startResizing}
      >
           <div className="w-1 h-12 bg-gray-300 group-hover:bg-blue-500 rounded-full transition-all"></div>
      </div>

      <div className={`flex-1 h-full overflow-y-auto overflow-x-auto bg-gray-200 p-4 md:p-8 justify-center relative print:w-full print:h-auto print:overflow-visible print:p-0 print:m-0 print:bg-white print:block print:static pt-20 md:pt-8 ${mobileView === 'preview' ? 'flex' : 'hidden'} md:flex`}>
         <div className="transform md:scale-[0.55] lg:scale-[0.65] xl:scale-[0.85] 2xl:scale-100 origin-top transition-transform duration-300 ease-out">
            <QuotationPreview data={data} />
         </div>
      </div>
    </main>
  );
}

export default function CreateQuotation() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading...</div>}>
      <CreateQuotationContent />
    </Suspense>
  );
}
