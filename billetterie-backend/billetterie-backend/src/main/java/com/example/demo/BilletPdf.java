package com.example.demo;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.oned.Code128Writer;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.util.Matrix;

@SuppressWarnings("unused")
final class BilletPdf {
    private static final PDType1Font NORMAL = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
    private static final PDType1Font GRAS = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("d MMMM uuuu 'à' HH:mm", Locale.FRENCH)
            .withZone(ZoneId.of("Africa/Casablanca"));

    record Donnees(String reference, String titre, String zone, BigDecimal prix,
                   OffsetDateTime date, String lieu, byte[] photo) {}

    static byte[] generer(Donnees billet) throws IOException {
        try (var document = new PDDocument(); var sortie = new ByteArrayOutputStream()) {
            var page = new PDPage(new PDRectangle(880, 310));
            document.addPage(page);
            document.getDocumentInformation().setTitle("TickVibe - Billet - " + billet.titre());
            document.getDocumentInformation().setAuthor("TickVibe");
            try (var dessin = new PDPageContentStream(document, page)) {
                fond(dessin, 35, 21, 64, 0, 0, 880, 310);
                dessinerPhoto(document, dessin, billet.photo());
                fond(dessin, 249, 205, 68, 283, 0, 5, 310);
                fond(dessin, 250, 248, 255, 681, 0, 199, 310);
                dessin.setStrokingColor(new Color(139, 123, 166));
                dessin.setLineDashPattern(new float[]{4, 5}, 0);
                dessin.moveTo(681, 0);
                dessin.lineTo(681, 310);
                dessin.stroke();

                try (var logo = BilletPdf.class.getResourceAsStream("/tickvibe.png")) {
                    if (logo == null) throw new IOException("Logo TickVibe introuvable.");
                    PDImageXObject marque = PDImageXObject.createFromByteArray(document, logo.readAllBytes(), "TickVibe");
                    dessin.drawImage(marque, 310, 266, 115, 115f * marque.getHeight() / marque.getWidth());
                }
                texte(dessin, GRAS, 11, 440, 275, "BILLET VIRTUEL", 215, true);
                titre(dessin, billet.titre());
                texte(dessin, GRAS, 17, 310, 153, billet.zone(), 343, true);
                texte(dessin, GRAS, 24, 310, 116, billet.prix().toPlainString().replace('.', ',') + " MAD", 343, true);
                texte(dessin, NORMAL, 13, 310, 72, DATE.format(billet.date()), 343, true);
                texte(dessin, NORMAL, 13, 310, 48, billet.lieu(), 343, true);

                codeBarres(dessin, billet.reference());
                texte(dessin, GRAS, 10, 710, 64, "RÉFÉRENCE DU BILLET", 145, false);
                String reference = billet.reference();
                texte(dessin, NORMAL, 9, 710, 46, reference.substring(0, Math.min(reference.length(), 18)), 145, false);
                if (reference.length() > 18) {
                    texte(dessin, NORMAL, 9, 710, 32, reference.substring(18), 145, false);
                }
            }
            document.save(sortie);
            return sortie.toByteArray();
        }
    }

    private static void dessinerPhoto(PDDocument document, PDPageContentStream dessin, byte[] photo) throws IOException {
        if (photo == null) {
            fond(dessin, 72, 45, 106, 0, 0, 283, 310);
            texte(dessin, GRAS, 23, 26, 146, "Concert", 230, true);
            return;
        }
        PDImageXObject image = PDImageXObject.createFromByteArray(document, photo, "Affiche");
        float echelle = Math.max(283f / image.getWidth(), 310f / image.getHeight());
        float largeur = echelle * image.getWidth();
        float hauteur = echelle * image.getHeight();
        dessin.saveGraphicsState();
        dessin.addRect(0, 0, 283, 310);
        dessin.clip();
        dessin.drawImage(image, (283 - largeur) / 2, (310 - hauteur) / 2, largeur, hauteur);
        dessin.restoreGraphicsState();
    }

    private static void titre(PDPageContentStream dessin, String valeur) throws IOException {
        String ligne = "";
        String suite = "";
        for (String mot : valeur.strip().split("\\s+")) {
            String candidat = ligne.isEmpty() ? mot : ligne + " " + mot;
            if (!suite.isEmpty() || (!ligne.isEmpty() && largeur(GRAS, candidat, 28) > 343)) {
                suite += (suite.isEmpty() ? "" : " ") + mot;
            } else {
                ligne = candidat;
            }
        }
        texte(dessin, GRAS, 28, 310, 237, ligne, 343, true);
        if (!suite.isEmpty()) texte(dessin, GRAS, 28, 310, 204, suite, 343, true);
    }

    private static void codeBarres(PDPageContentStream dessin, String reference) throws IOException {
        boolean[] modules = new Code128Writer().encode(reference);
        float pas = 208f / (modules.length + 20);
        dessin.saveGraphicsState();
        dessin.transform(new Matrix(0, 1, -1, 0, 824, 79));
        dessin.setNonStrokingColor(new Color(23, 20, 34));
        for (int i = 0; i < modules.length; i++) {
            if (modules[i]) dessin.addRect((i + 10) * pas, 0, pas, 79);
        }
        dessin.fill();
        dessin.restoreGraphicsState();
    }

    private static void fond(PDPageContentStream dessin, int r, int v, int b,
                             float x, float y, float largeur, float hauteur) throws IOException {
        dessin.setNonStrokingColor(new Color(r, v, b));
        dessin.addRect(x, y, largeur, hauteur);
        dessin.fill();
    }

    private static void texte(PDPageContentStream dessin, PDType1Font police, float taille,
                              float x, float y, String valeur, float max, boolean clair) throws IOException {
        String contenu = compatible(police, valeur);
        if (largeur(police, contenu, taille) > max) {
            do {
                contenu = contenu.substring(0, contenu.length() - 1);
            } while (largeur(police, contenu + "...", taille) > max);
            contenu = contenu.stripTrailing() + "...";
        }
        if (clair) dessin.setNonStrokingColor(new Color(255, 248, 235));
        else dessin.setNonStrokingColor(new Color(30, 24, 44));
        dessin.beginText();
        dessin.setFont(police, taille);
        dessin.newLineAtOffset(x, y);
        dessin.showText(contenu);
        dessin.endText();
    }

    private static float largeur(PDType1Font police, String valeur, float taille) throws IOException {
        return police.getStringWidth(compatible(police, valeur)) * taille / 1000;
    }

    private static String compatible(PDType1Font police, String valeur) throws IOException {
        var texte = new StringBuilder();
        for (int i = 0; i < valeur.length();) {
            int point = valeur.codePointAt(i);
            i += Character.charCount(point);
            String caractere = Character.isWhitespace(point) ? " " : Character.toString(point);
            try {
                police.encode(caractere);
                texte.append(caractere);
            } catch (IllegalArgumentException absent) {
                texte.append('?');
            }
        }
        return texte.toString();
    }
}
