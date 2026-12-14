import XCTest

final class CheckAnniversaryLayout: XCTestCase {
    func testPhotoSizes() {
        var count = 0
        for (w, h, large) in [(292, 141, false), (329, 155, false), (338, 158, false),
                              (364, 170, false), (292, 311, true), (338, 354, true),
                              (364, 382, true), (400, 425, true)] {
            let pad = large ? 24 : 20
            let minWidth: CGFloat = 102
            let minHeight: CGFloat = large ? 62 : 44
            let tolerance: CGFloat = 0.001
            let space = CGSize(width: CGFloat(w - pad), height: CGFloat(h - pad))
            for n in 1...400 {
                let src = CGSize(width: CGFloat(n), height: 100)
                let plan = AnniversaryLayout(image: src, space: space, large: large)
                let photo = plan.size
                XCTAssertTrue(photo.width > 0 && photo.height > 0)
                let photoRatio = photo.width / photo.height
                let originalRatio = src.width / src.height
                XCTAssertEqual(photoRatio, originalRatio, accuracy: 0.00001)
                let maxWidth: CGFloat = space.width + tolerance
                let maxHeight: CGFloat = space.height + tolerance
                XCTAssertLessThanOrEqual(photo.width, maxWidth)
                XCTAssertLessThanOrEqual(photo.height, maxHeight)
                if plan.beside {
                    let room: CGFloat = maxWidth - photo.width - plan.trailing - plan.gap
                    XCTAssertGreaterThanOrEqual(room, minWidth)
                } else {
                    let room: CGFloat = maxHeight - photo.height - plan.gap
                    XCTAssertGreaterThanOrEqual(room, minHeight)
                }
                if large && n == 56 { XCTAssertTrue(plan.beside) }
                if large && n == 178 { XCTAssertTrue(plan.splitCaption) }
                if !large && n == 100 { XCTAssertTrue(plan.beside) }
                count += 1
            }
        }
        print("Verified \(count) photo layouts")
    }
}
