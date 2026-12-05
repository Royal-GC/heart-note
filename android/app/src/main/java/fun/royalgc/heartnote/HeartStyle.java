package fun.royalgc.heartnote;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.Button;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

final class HeartStyle {
    static final int PAPER = 0xFFFFF7F0;
    static final int CARD = 0xFFFFFCF8;
    static final int INK = 0xFF412A36;
    static final int MUTED = 0xFF765969;
    static final int WINE = 0xFF8E3456;
    static final int WINE_INK = 0xFF6C233D;
    static final int LINE = 0xFFEEDBD9;
    static final int BLUSH = 0xFFF8E0E6;
    static final int LAVENDER = 0xFFEFE3F2;
    private final Context context;

    HeartStyle(Context context) { this.context = context; }

    int dp(int amount) {
        return Math.round(amount * context.getResources().getDisplayMetrics().density);
    }

    TextView label(CharSequence text, int size, int color) {
        TextView label = new TextView(context);
        label.setText(text);
        label.setTextColor(color);
        label.setTextSize(size);
        return label;
    }

    TextView pageTitle(String text) {
        TextView title = label(text, 21, INK);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        if (Build.VERSION.SDK_INT >= 28) title.setAccessibilityHeading(true);
        return title;
    }

    TextView sectionTitle(String text) {
        TextView title = label(text, 16, INK);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        if (Build.VERSION.SDK_INT >= 28) title.setAccessibilityHeading(true);
        return title;
    }

    Drawable icon(int resource, int size, int color) {
        Drawable icon = context.getDrawable(resource).mutate();
        icon.setBounds(0, 0, dp(size), dp(size));
        icon.setTint(color);
        return icon;
    }

    ImageButton iconButton(int resource, String label, Runnable action) {
        ImageButton button = new ImageButton(context);
        button.setImageDrawable(icon(resource, 22, WINE));
        button.setPadding(dp(11), dp(11), dp(11), dp(11));
        button.setScaleType(ImageView.ScaleType.FIT_CENTER);
        button.setBackground(selection(Color.TRANSPARENT, 14, 0));
        button.setContentDescription(label);
        button.setOnClickListener(view -> action.run());
        return button;
    }

    RippleDrawable selection(int color, int radius, int stroke) {
        return new RippleDrawable(ColorStateList.valueOf(0x228E3456), surface(color, radius, stroke), null);
    }

    TextView button(String text, boolean primary, Runnable action) {
        TextView button = label(text, 14, primary ? Color.WHITE : WINE);
        button.setGravity(Gravity.CENTER);
        button.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        button.setPadding(dp(8), dp(5), dp(8), dp(5));
        button.setMinHeight(dp(48));
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(primary ? 0x30FFFFFF : 0x228E3456),
                surface(primary ? WINE : CARD, 16, primary ? 0 : LINE), null));
        button.setOnClickListener(view -> action.run());
        button.setFocusable(true);
        button.setAccessibilityDelegate(new View.AccessibilityDelegate() {
            @Override public void onInitializeAccessibilityNodeInfo(View host, AccessibilityNodeInfo info) {
                super.onInitializeAccessibilityNodeInfo(host, info);
                info.setClassName(Button.class.getName());
            }
        });
        return button;
    }

    TextView compactButton(String text, boolean primary, Runnable action) {
        TextView button = button(text, primary, action);
        button.setTextSize(13);
        button.setMinHeight(dp(40));
        button.setPadding(dp(5), dp(3), dp(5), dp(3));
        return button;
    }

    LinearLayout column() {
        LinearLayout layout = new LinearLayout(context);
        layout.setOrientation(LinearLayout.VERTICAL);
        return layout;
    }

    GradientDrawable surface(int color, int radius, int stroke) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radius));
        if (stroke != 0) drawable.setStroke(dp(1), stroke);
        return drawable;
    }

    GradientDrawable ribbon(int first, int second, int radius) {
        GradientDrawable drawable = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{first, second});
        drawable.setCornerRadius(dp(radius));
        return drawable;
    }

    void add(LinearLayout group, View view, int topMargin) {
        LinearLayout.LayoutParams parameters = new LinearLayout.LayoutParams(-1, -2);
        parameters.topMargin = dp(topMargin);
        group.addView(view, parameters);
    }
}
