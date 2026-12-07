declare module '@paystack/inline-js' {
  export interface PaystackSuccessTransaction {
    id?: number | string;
    reference: string;
    message?: string;
    status?: string;
    trans?: string;
    transaction?: string;
  }

  export interface PaystackLoadResponse {
    id?: number;
    accessCode?: string;
  }

  export interface PaystackErrorResponse {
    message?: string;
  }

  export interface PaystackResumeCallbacks {
    onSuccess?: (transaction: PaystackSuccessTransaction) => void;
    onLoad?: (response: PaystackLoadResponse) => void;
    onCancel?: () => void;
    onError?: (error: PaystackErrorResponse) => void;
  }

  export default class PaystackPop {
    resumeTransaction(accessCode: string, callbacks?: PaystackResumeCallbacks): unknown;
    cancelTransaction(transactionOrId: unknown): void;
  }
}
