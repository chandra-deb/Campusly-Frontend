declare interface UQRCodeModule {
    isBlack: boolean;
    color: string;
}

declare module 'uqrcodejs' {
    interface UQRCodeInstance {
        data: string;
        size: number;
        margin: number;
        foregroundColor: string;
        backgroundColor: string;
        modules: UQRCodeModule[][];
        make(): void;
    }

    const UQRCode: {
        new (): UQRCodeInstance;
    };

    export default UQRCode;
}