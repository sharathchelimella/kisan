import { useState, useRef } from "react";
import { Link } from "react-router-dom";
import {
  MoreHorizontal,
  Eye,
  Tractor,
  WalletCards,
  FileText,
  Pencil,
  Trash2,
  Archive,
} from "lucide-react";
import type { Farmer } from "@kisan/contracts";
import { ActionMenuPortal } from "./ActionMenuPortal";

export interface FarmerActionMenuProps {
  farmer: Farmer;
  onEdit: (farmer: Farmer) => void;
  onDelete: (farmer: Farmer) => void;
}

export function FarmerActionMenu({
  farmer,
  onEdit,
  onDelete,
}: FarmerActionMenuProps) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  return (
    <div className="relative inline-block text-left">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="p-1.5 rounded-lg text-[#647067] hover:text-[#17251C] hover:bg-emerald-50 transition-colors cursor-pointer"
        aria-label={`Actions for ${farmer.name}`}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>

      <ActionMenuPortal
        open={open}
        anchorRef={buttonRef}
        onClose={() => setOpen(false)}
        estimatedHeight={195}
        className="w-44 bg-white rounded-xl shadow-xl border border-[#E3E8E4] py-1 text-xs font-medium text-left"
      >
        <Link
          role="menuitem"
          to={`/farmers/${farmer.id}`}
          onClick={() => setOpen(false)}
          className="flex items-center gap-2.5 px-3.5 py-1.5 text-[#17251C] hover:bg-emerald-50/50 hover:text-[#064B35] transition-colors no-underline"
        >
          <Eye size={14} className="text-[#647067]" aria-hidden="true" />
          <span>View Details</span>
        </Link>

        <Link
          role="menuitem"
          to={`/jobs/new?farmerId=${encodeURIComponent(farmer.id)}`}
          onClick={() => setOpen(false)}
          className="flex items-center gap-2.5 px-3.5 py-1.5 text-[#17251C] hover:bg-emerald-50/50 hover:text-[#064B35] transition-colors no-underline"
        >
          <Tractor size={14} className="text-[#647067]" aria-hidden="true" />
          <span>Add Work</span>
        </Link>

        <Link
          role="menuitem"
          to={`/payments?farmerId=${encodeURIComponent(farmer.id)}`}
          onClick={() => setOpen(false)}
          className="flex items-center gap-2.5 px-3.5 py-1.5 text-[#17251C] hover:bg-emerald-50/50 hover:text-[#064B35] transition-colors no-underline"
        >
          <WalletCards size={14} className="text-[#647067]" aria-hidden="true" />
          <span>Record Payment</span>
        </Link>

        <Link
          role="menuitem"
          to={`/invoices?farmerId=${encodeURIComponent(farmer.id)}`}
          onClick={() => setOpen(false)}
          className="flex items-center gap-2.5 px-3.5 py-1.5 text-[#17251C] hover:bg-emerald-50/50 hover:text-[#064B35] transition-colors no-underline"
        >
          <FileText size={14} className="text-[#647067]" aria-hidden="true" />
          <span>View Bills</span>
        </Link>

        <button
          role="menuitem"
          type="button"
          onClick={() => {
            setOpen(false);
            onEdit(farmer);
          }}
          className="w-full text-left flex items-center gap-2.5 px-3.5 py-1.5 text-[#17251C] hover:bg-emerald-50/50 hover:text-[#064B35] transition-colors cursor-pointer"
        >
          <Pencil size={14} className="text-[#647067]" aria-hidden="true" />
          <span>Edit Farmer</span>
        </button>

        <button
          role="menuitem"
          type="button"
          onClick={() => {
            setOpen(false);
            onDelete(farmer);
          }}
          className={`w-full text-left flex items-center gap-2.5 px-3.5 py-1.5 border-t border-[#F1F5F3] mt-1 transition-colors cursor-pointer ${
            farmer.totalWorks && farmer.totalWorks > 0
              ? "text-amber-700 hover:bg-amber-50"
              : "text-red-600 hover:bg-red-50"
          }`}
        >
          {farmer.totalWorks && farmer.totalWorks > 0 ? (
            <>
              <Archive size={14} className="text-amber-700" aria-hidden="true" />
              <span>Archive Farmer</span>
            </>
          ) : (
            <>
              <Trash2 size={14} className="text-red-600" aria-hidden="true" />
              <span>Delete</span>
            </>
          )}
        </button>
      </ActionMenuPortal>
    </div>
  );
}
