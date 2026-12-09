// Status is carried by the word itself; the tone only reinforces it (never colour alone).
const STYLES = {
  confirmed: "border-[#15120F] text-[#15120F]",
  processing: "border-[#A8823E] text-[#6B5226] bg-[#A8823E]/10",
  shipped: "border-[#15120F] bg-[#15120F] text-[#F1E6D4]",
  delivered: "border-[#2F4A3A] bg-[#2F4A3A] text-[#F1E6D4]",
  cancelled: "border-[#8B3A25] text-[#8B3A25] line-through decoration-1",
};

export const OrderStatusBadge = ({ status, className = "" }) => (
  <span className={`inline-block border font-mono text-[10px] tracking-[0.1em] uppercase px-1.5 py-0.5 whitespace-nowrap ${STYLES[status] || "border-[#D6CDBE] text-[#57514A]"} ${className}`}>
    {status}
  </span>
);
