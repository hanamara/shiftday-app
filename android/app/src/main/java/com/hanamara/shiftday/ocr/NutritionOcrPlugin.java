package com.hanamara.shiftday.ocr;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions;

/**
 * 100% 오프라인 무료 온디바이스 한국어 OCR (Google ML Kit Bundled)
 * Gemini API 키 소모 없이 1차 영양성분표 텍스트를 즉시 추출합니다.
 */
@CapacitorPlugin(name = "NutritionOcr")
public class NutritionOcrPlugin extends Plugin {

    @PluginMethod
    public void recognizeKoreanText(PluginCall call) {
        String base64 = call.getString("base64", "");
        if (base64 == null || base64.isEmpty()) {
            call.reject("이미지 데이터가 비어 있습니다.");
            return;
        }

        try {
            byte[] decoded = Base64.decode(base64, Base64.DEFAULT);
            Bitmap bitmap = BitmapFactory.decodeByteArray(decoded, 0, decoded.length);
            if (bitmap == null) {
                call.reject("이미지를 디코딩하지 못했습니다.");
                return;
            }

            InputImage image = InputImage.fromBitmap(bitmap, 0);
            TextRecognizer recognizer = TextRecognition.getClient(
                new KoreanTextRecognizerOptions.Builder().build()
            );

            recognizer
                .process(image)
                .addOnSuccessListener(visionText -> {
                    JSObject ret = new JSObject();
                    ret.put("text", visionText.getText() != null ? visionText.getText() : "");
                    recognizer.close();
                    bitmap.recycle();
                    call.resolve(ret);
                })
                .addOnFailureListener(e -> {
                    recognizer.close();
                    bitmap.recycle();
                    call.reject("오프라인 OCR 실패: " + e.getMessage());
                });
        } catch (Exception e) {
            call.reject("OCR 처리 오류: " + e.getMessage());
        }
    }
}
