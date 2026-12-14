import Foundation

/// The given bounds exclude the card's outer inset. Choose the arrangement
/// which leaves more of the original photograph visible at its natural ratio.
struct AnniversaryLayout {
    let size: CGSize
    let beside: Bool
    let splitCaption: Bool
    let gap: CGFloat
    let trailing: CGFloat

    init(image: CGSize, space: CGSize, large: Bool) {
        let gap: CGFloat = large ? 12 : 9
        let captionWidth = min(122, max(102, space.width * 0.34))
        let captionHeight: CGFloat = large ? 62 : 44
        let ratio = max(1, image.width) / max(1, image.height)
        let width = max(0, space.width)
        let height = max(0, space.height)
        let side = min(max(0, width - captionWidth - gap), height * ratio)
        let above = min(width, max(0, height - captionHeight - gap) * ratio)
        let beside = side >= above
        let photoWidth = max(side, above)
        let photoHeight = photoWidth / ratio
        self.size = CGSize(width: photoWidth, height: photoHeight)
        self.beside = beside
        self.gap = gap
        // Give a narrow portrait a little breathing room on the right and
        // distribute the slack above and below a panorama between two labels.
        self.trailing = beside ? min(28, max(0, (width - gap - captionWidth - photoWidth) * 0.26)) : 0
        self.splitCaption = large && !beside && height - photoHeight >= 123
    }
}
