import mongoose from "mongoose";

const invoiceLineItemSchema = new mongoose.Schema(
  {
    description: {
      type: String,
      required: true,
      trim: true,
    },
    creatorName: {
      type: String,
      default: "",
      trim: true,
    },
    creatorUrl: {
      type: String,
      default: "",
      trim: true,
    },
    qty: {
      type: Number,
      default: 1,
      min: 0,
    },
    rate: {
      type: Number,
      default: 0,
      min: 0,
    },
    amount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { _id: true }
);

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    invoiceDate: {
      type: String,
      default: () => new Date().toISOString().slice(0, 10),
      trim: true,
    },
    dueDate: {
      type: String,
      default: "",
      trim: true,
    },
    status: {
      type: String,
      enum: ["Draft", "Sent", "Paid", "Overdue"],
      default: "Draft",
    },
    fromCompany: {
      type: String,
      default: "Echove Media",
      trim: true,
    },
    fromDetails: {
      type: String,
      default:
        "Address : 11/7 Raksha manak bhawan , Mathura Road, Harayana 121003",
      trim: true,
    },
    billToDetails: {
      type: String,
      default:
        "Customer Name :- \nContact Person :- \nGSTIN / Tax ID :- \nBilling Address :- ",
      trim: true,
    },
    billToName: {
      type: String,
      default: "",
      trim: true,
    },
    billToCompany: {
      type: String,
      default: "",
      trim: true,
    },
    billToAddress: {
      type: String,
      default: "",
      trim: true,
    },
    billToTaxId: {
      type: String,
      default: "",
      trim: true,
    },
    campaignRef: {
      type: String,
      default: "",
      trim: true,
    },
    items: {
      type: [invoiceLineItemSchema],
      default: [],
    },
    reimbursementAmount: {
      type: Number,
      default: 0,
    },
    reimbursementLabel: {
      type: String,
      default: "Creator / Production Reimbursement",
      trim: true,
    },
    taxLabel: {
      type: String,
      default: "IGST",
      trim: true,
    },
    taxRate: {
      type: Number,
      default: 18,
      min: 0,
    },
    currencySymbol: {
      type: String,
      default: "₹",
      trim: true,
    },
    bankDetails: {
      type: String,
      default:
        "Beneficiary Name : ECHOVE MEDIA\nBank Name: PUNJAB NATIONAL BANK\nA/C NO: 2258002100027841\nIFSC code : PUNB0225800\nGSTIN: 06BTCPJ8351D1ZW\nPAN : BTCPJ8351D",
      trim: true,
    },
    signatoryName: {
      type: String,
      default: "Authorised signatory",
      trim: true,
    },
    terms: {
      type: String,
      default:
        "1. Payment should be cleared within the above mentioned due date.\n2. TDS, if applicable, may be deducted at the rate of 1% under the provisions of section 194C of the Income Tax Act,1961, on the Taxable Value excluding the Goods and Service Tax component of the Tax Invoice.\n3. We reserve the right to change our terms & conditions without notice.\n4. Please pay within 7 days from the date of invoice, overdue interest @ 14% will be charged on delayed payment.",
      trim: true,
    },
    createdBy: {
      type: String,
      default: "",
      trim: true,
    },
  },
  { timestamps: true }
);

export default mongoose.model("Invoice", invoiceSchema);