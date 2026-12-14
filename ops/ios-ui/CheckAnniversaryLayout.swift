import Foundation

@main
struct CheckAnniversaryLayout {
    static func main() {
        var count = 0
        for (w, h, large) in [(292, 141, false), (329, 155, false), (338, 158, false),
                              (364, 170, false), (292, 311, true), (338, 354, true),
                              (364, 382, true), (400, 425, true)] {
            let pad = large ? 24 : 20
            let space = CGSize(width: CGFloat(w - pad), height: CGFloat(h - pad))
            for n in 1...400 {
                let src = CGSize(width: CGFloat(n), height: 100)
                let plan = AnniversaryLayout(image: src, space: space, large: large)
                let photo = plan.size
                precondition(photo.width > 0 && photo.height > 0)
                let photoRatio = photo.width / photo.height
                let originalRatio = src.width / src.height
                precondition(abs(photoRatio - originalRatio) < 0.00001)
                precondition(photo.width <= space.width + 0.001 && photo.height <= space.height + 0.001)
                if plan.beside {
                    precondition(photo.width + plan.trailing + plan.gap + 102 <= space.width + 0.001)
                } else {
                    precondition(photo.height + plan.gap + (large ? 62 : 44) <= space.height + 0.001)
                }
                if large && n == 56 { precondition(plan.beside) }
                if large && n == 178 { precondition(plan.splitCaption) }
                if !large && n == 100 { precondition(plan.beside) }
                count += 1
            }
        }
        print("Verified \(count) photo layouts")
    }
}
