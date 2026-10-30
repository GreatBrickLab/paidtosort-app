import Code128Reader from "@zxing/library/esm/core/oned/Code128Reader";
import Code39Reader from "@zxing/library/esm/core/oned/Code39Reader";
import MultiFormatUPCEANReader from "@zxing/library/esm/core/oned/MultiFormatUPCEANReader";
import ITFReader from "@zxing/library/esm/core/oned/ITFReader";
import QRCodeReader from "@zxing/library/esm/core/qrcode/QRCodeReader";
import BarcodeFormat from "@zxing/library/esm/core/BarcodeFormat";
import DecodeHintType from "@zxing/library/esm/core/DecodeHintType";
import BinaryBitmap from "@zxing/library/esm/core/BinaryBitmap";
import HybridBinarizer from "@zxing/library/esm/core/common/HybridBinarizer";
import RGBLuminanceSource from "@zxing/library/esm/core/RGBLuminanceSource";
// returns text or null for an ImageData-like {data,width,height}
const F = BarcodeFormat, hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [F.CODE_128, F.CODE_39, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.ITF]], [DecodeHintType.TRY_HARDER, true]]);
const readers = [new Code128Reader(), new Code39Reader(), new MultiFormatUPCEANReader(hints), new ITFReader(), new QRCodeReader()];
window.PTSZX = { decode(img) { const n = img.width * img.height, g = new Uint8ClampedArray(n), d = img.data;
  for (let i = 0; i < n; i++) g[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
  const bmp = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(g, img.width, img.height)));
  for (const r of readers) { try { return r.decode(bmp, hints).getText(); } catch (e) { r.reset?.(); } } return null; } };
