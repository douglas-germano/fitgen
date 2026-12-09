import Charts
import SwiftUI

extension View {
    /// Muted axis labels and hairline grid for Swift Charts on the dark cinematic surface.
    func cinematicChartAxes(xFormat: Date.FormatStyle = .dateTime.weekday(.narrow), xCount: Int = 7) -> some View {
        self
            .chartXAxis {
                AxisMarks(values: .automatic(desiredCount: xCount)) { _ in
                    AxisValueLabel(format: xFormat).foregroundStyle(Theme.inkMuted)
                }
            }
            .chartYAxis {
                AxisMarks { _ in
                    AxisGridLine().foregroundStyle(Theme.borderSubtle)
                    AxisValueLabel().foregroundStyle(Theme.inkMuted)
                }
            }
    }
}
