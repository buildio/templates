FROM maven:3.9.11-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml ./
RUN mvn -B -ntp dependency:go-offline
COPY src ./src
RUN mvn -B -ntp verify

FROM eclipse-temurin:21-jre-jammy
WORKDIR /app
ENV HOST=0.0.0.0 PORT=5170 JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70 -XX:+ExitOnOutOfMemoryError"
RUN groupadd --gid 1000 app && useradd --uid 1000 --gid app --create-home app
COPY --from=build --chown=app:app /app/target/app.jar ./app.jar
USER app
EXPOSE 5170
CMD ["java", "-jar", "app.jar"]
