FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY global.json Directory.Build.props ./
COPY src/Odonto.Api/*.csproj src/Odonto.Api/packages.lock.json ./src/Odonto.Api/
RUN dotnet restore src/Odonto.Api/Odonto.Api.csproj --locked-mode
COPY src/Odonto.Api ./src/Odonto.Api
RUN dotnet publish src/Odonto.Api/Odonto.Api.csproj -c Release --no-restore -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app .
RUN mkdir -p /keys && chown $APP_UID /keys
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "Odonto.Api.dll"]
